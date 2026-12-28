package com.drisho.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

@CapacitorPlugin(name = "DrishoStorage")
public class DrishoStoragePlugin extends Plugin {

    private static final String MIME_DIR = DocumentsContract.Document.MIME_TYPE_DIR;

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
            Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        startActivityForResult(call, intent, "handlePickFolderResult");
    }

    @ActivityCallback
    private void handlePickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject res = new JSObject();
            res.put("canceled", true);
            call.resolve(res);
            return;
        }

        Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            JSObject res = new JSObject();
            res.put("canceled", true);
            call.resolve(res);
            return;
        }

        try {
            int takeFlags =
                Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
            getContext().getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
        } catch (Exception ignored) {
            // Some providers do not require or allow persistable grants; continue cleanly
        }

        String label = resolveTreeLabel(treeUri);
        JSObject res = new JSObject();
        res.put("canceled", false);
        res.put("uri", treeUri.toString());
        res.put("label", label);
        call.resolve(res);
    }

    @PluginMethod
    public void checkFolder(PluginCall call) {
        String uriString = call.getString("uri");
        if (uriString == null || uriString.isEmpty()) {
            JSObject res = new JSObject();
            res.put("reachable", false);
            res.put("label", "");
            call.resolve(res);
            return;
        }

        Uri treeUri = Uri.parse(uriString);
        boolean hasGrant = hasPersistedGrant(treeUri);
        boolean readable = false;
        String label = resolveTreeLabel(treeUri);

        if (hasGrant) {
            try {
                Uri docUri = DocumentsContract.buildDocumentUriUsingTree(
                    treeUri,
                    DocumentsContract.getTreeDocumentId(treeUri)
                );
                try (
                    Cursor cursor = getContext()
                        .getContentResolver()
                        .query(
                            docUri,
                            new String[] { DocumentsContract.Document.COLUMN_DOCUMENT_ID },
                            null,
                            null,
                            null
                        )
                ) {
                    readable = cursor != null && cursor.moveToFirst();
                }
            } catch (Exception e) {
                readable = false;
            }
        }

        JSObject res = new JSObject();
        res.put("reachable", readable);
        res.put("label", label);
        call.resolve(res);
    }

    @PluginMethod
    public void readDirectory(PluginCall call) {
        String uriString = call.getString("uri");
        if (uriString == null || uriString.isEmpty()) {
            call.reject("Missing folder uri");
            return;
        }
        try {
            Uri treeUri = Uri.parse(uriString);
            List<FileEntry> entries = collectFiles(treeUri);
            JSArray arr = new JSArray();
            for (FileEntry entry : entries) {
                JSObject obj = new JSObject();
                obj.put("relPath", entry.relPath);
                obj.put("content", entry.content);
                arr.put(obj);
            }
            JSObject res = new JSObject();
            res.put("files", arr);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to read Android folder: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void writeFiles(PluginCall call) {
        String uriString = call.getString("uri");
        JSArray files = call.getArray("files");
        if (uriString == null || uriString.isEmpty() || files == null) {
            call.reject("Missing uri or files");
            return;
        }

        try {
            Uri treeUri = Uri.parse(uriString);
            String rootDocId = DocumentsContract.getTreeDocumentId(treeUri);
            int written = 0;

            for (int i = 0; i < files.length(); i++) {
                JSONObject item = files.getJSONObject(i);
                String relPath = item.getString("relPath");
                String content = item.getString("content");
                writeRelativeFile(treeUri, rootDocId, relPath, content);
                written++;
            }

            JSObject res = new JSObject();
            res.put("written", written);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to write files to Android folder: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void deleteFiles(PluginCall call) {
        String uriString = call.getString("uri");
        JSArray relPaths = call.getArray("relPaths");
        if (uriString == null || uriString.isEmpty() || relPaths == null) {
            call.reject("Missing uri or relPaths");
            return;
        }

        try {
            Uri treeUri = Uri.parse(uriString);
            String rootDocId = DocumentsContract.getTreeDocumentId(treeUri);
            int deleted = 0;
            for (int i = 0; i < relPaths.length(); i++) {
                String relPath = relPaths.getString(i);
                if (deleteRelativeFile(treeUri, rootDocId, relPath)) {
                    deleted++;
                }
            }
            JSObject res = new JSObject();
            res.put("deleted", deleted);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to delete files: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void migrateFolder(PluginCall call) {
        String fromUriStr = call.getString("fromUri");
        String toUriStr = call.getString("toUri");
        String mode = call.getString("mode", "copy");
        if (fromUriStr == null || toUriStr == null) {
            call.reject("Missing source or destination folder uri");
            return;
        }

        try {
            Uri fromUri = Uri.parse(fromUriStr);
            Uri toUri = Uri.parse(toUriStr);
            String toRootId = DocumentsContract.getTreeDocumentId(toUri);
            String fromRootId = DocumentsContract.getTreeDocumentId(fromUri);

            List<FileEntry> sourceFiles = collectFiles(fromUri);
            int verified = 0;
            for (FileEntry f : sourceFiles) {
                String expected = sha256Hex(f.content);
                Uri destDoc = writeRelativeFile(toUri, toRootId, f.relPath, f.content);
                String readBack = readDocumentText(destDoc);
                if (!expected.equals(sha256Hex(readBack))) {
                    call.reject("Verification failed for " + f.relPath);
                    return;
                }
                verified++;
            }

            if ("move".equals(mode)) {
                for (FileEntry f : sourceFiles) {
                    deleteRelativeFile(fromUri, fromRootId, f.relPath);
                }
            }

            JSObject res = new JSObject();
            res.put("migrated", sourceFiles.size());
            res.put("verified", verified);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Folder migration failed: " + e.getMessage(), e);
        }
    }

    private boolean hasPersistedGrant(Uri treeUri) {
        List<UriPermission> perms = getContext().getContentResolver().getPersistedUriPermissions();
        for (UriPermission p : perms) {
            if (p.getUri().equals(treeUri) && p.isReadPermission() && p.isWritePermission()) {
                return true;
            }
        }
        return false;
    }

    private String resolveTreeLabel(Uri treeUri) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
            try (
                Cursor cursor = getContext()
                    .getContentResolver()
                    .query(
                        docUri,
                        new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME },
                        null,
                        null,
                        null
                    )
            ) {
                if (cursor != null && cursor.moveToFirst()) {
                    String name = cursor.getString(0);
                    if (name != null && !name.isEmpty()) return name;
                }
            }
            int slash = docId.lastIndexOf('/');
            return slash >= 0 ? docId.substring(slash + 1) : docId;
        } catch (Exception e) {
            return "Android Folder";
        }
    }

    private List<FileEntry> collectFiles(Uri treeUri) throws Exception {
        List<FileEntry> out = new ArrayList<>();
        String rootId = DocumentsContract.getTreeDocumentId(treeUri);
        for (ChildDoc child : listChildren(treeUri, rootId)) {
            if (!child.isDirectory && (child.name.endsWith(".fountain") || child.name.endsWith(".md") || child.name.endsWith(".drisho.json"))) {
                Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, child.docId);
                out.add(new FileEntry(child.name, readDocumentText(docUri)));
            } else if (child.isDirectory && "snapshots".equals(child.name)) {
                for (ChildDoc scriptDir : listChildren(treeUri, child.docId)) {
                    if (!scriptDir.isDirectory) continue;
                    for (ChildDoc snap : listChildren(treeUri, scriptDir.docId)) {
                        if (!snap.isDirectory && snap.name.endsWith(".json")) {
                            Uri snapUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, snap.docId);
                            out.add(new FileEntry("snapshots/" + scriptDir.name + "/" + snap.name, readDocumentText(snapUri)));
                        }
                    }
                }
            }
        }
        return out;
    }

    private List<ChildDoc> listChildren(Uri treeUri, String parentDocId) {
        List<ChildDoc> children = new ArrayList<>();
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        String[] projection = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
        };
        try (Cursor c = getContext().getContentResolver().query(childrenUri, projection, null, null, null)) {
            if (c == null) return children;
            while (c.moveToNext()) {
                String id = c.getString(0);
                String name = c.getString(1);
                String mime = c.getString(2);
                if (id != null && name != null) {
                    children.add(new ChildDoc(id, name, MIME_DIR.equals(mime)));
                }
            }
        }
        return children;
    }

    private ChildDoc findChild(Uri treeUri, String parentDocId, String displayName) {
        for (ChildDoc child : listChildren(treeUri, parentDocId)) {
            if (displayName.equals(child.name)) return child;
        }
        return null;
    }

    private String ensureSubdir(Uri treeUri, String rootDocId, String[] dirParts) throws Exception {
        String currentId = rootDocId;
        ContentResolver resolver = getContext().getContentResolver();
        for (String part : dirParts) {
            if (part == null || part.isEmpty()) continue;
            ChildDoc existing = findChild(treeUri, currentId, part);
            if (existing != null && existing.isDirectory) {
                currentId = existing.docId;
            } else {
                Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, currentId);
                Uri created = DocumentsContract.createDocument(resolver, parentUri, MIME_DIR, part);
                if (created == null) {
                    throw new IllegalStateException("Could not create folder: " + part);
                }
                currentId = DocumentsContract.getDocumentId(created);
            }
        }
        return currentId;
    }

    private Uri writeRelativeFile(Uri treeUri, String rootDocId, String relPath, String content) throws Exception {
        String[] parts = relPath.split("/");
        if (parts.length == 0) throw new IllegalArgumentException("Empty path");
        String fileName = parts[parts.length - 1];
        String[] dirs = new String[parts.length - 1];
        System.arraycopy(parts, 0, dirs, 0, dirs.length);

        String parentId = ensureSubdir(treeUri, rootDocId, dirs);
        ContentResolver resolver = getContext().getContentResolver();

        ChildDoc existing = findChild(treeUri, parentId, fileName);
        Uri targetUri;
        if (existing != null && !existing.isDirectory) {
            targetUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, existing.docId);
        } else {
            Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, parentId);
            String mime = fileName.endsWith(".json") ? "application/json" : "text/plain";
            targetUri = DocumentsContract.createDocument(resolver, parentUri, mime, fileName);
            if (targetUri == null) {
                throw new IllegalStateException("Could not create file: " + relPath);
            }
        }

        try (OutputStream out = resolver.openOutputStream(targetUri, "wt")) {
            if (out == null) throw new IllegalStateException("Cannot open output stream for " + relPath);
            out.write(content.getBytes(StandardCharsets.UTF_8));
            out.flush();
        }
        return targetUri;
    }

    private boolean deleteRelativeFile(Uri treeUri, String rootDocId, String relPath) {
        try {
            String[] parts = relPath.split("/");
            String currentId = rootDocId;
            for (int i = 0; i < parts.length - 1; i++) {
                if (parts[i].isEmpty()) continue;
                ChildDoc sub = findChild(treeUri, currentId, parts[i]);
                if (sub == null || !sub.isDirectory) return false;
                currentId = sub.docId;
            }
            ChildDoc target = findChild(treeUri, currentId, parts[parts.length - 1]);
            if (target == null) return false;
            Uri targetUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, target.docId);
            return DocumentsContract.deleteDocument(getContext().getContentResolver(), targetUri);
        } catch (Exception e) {
            return false;
        }
    }

    private String readDocumentText(Uri docUri) throws Exception {
        try (
            InputStream in = getContext().getContentResolver().openInputStream(docUri);
            ByteArrayOutputStream buffer = new ByteArrayOutputStream()
        ) {
            if (in == null) return "";
            byte[] chunk = new byte[8192];
            int n;
            while ((n = in.read(chunk)) != -1) {
                buffer.write(chunk, 0, n);
            }
            return buffer.toString(StandardCharsets.UTF_8.name());
        }
    }

    private static String sha256Hex(String input) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder(digest.length * 2);
        for (byte b : digest) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    private static final class ChildDoc {
        final String docId;
        final String name;
        final boolean isDirectory;

        ChildDoc(String docId, String name, boolean isDirectory) {
            this.docId = docId;
            this.name = name;
            this.isDirectory = isDirectory;
        }
    }

    private static final class FileEntry {
        final String relPath;
        final String content;

        FileEntry(String relPath, String content) {
            this.relPath = relPath;
            this.content = content;
        }
    }
}
