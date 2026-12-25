package com.drisho.app;

import android.app.Activity;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(name = "DrishoGoogleAuth")
public class DrishoGoogleAuthPlugin extends Plugin {

    private ActivityResultLauncher<IntentSenderRequest> intentSenderLauncher;

    @Override
    public void load() {
        super.load();
        intentSenderLauncher = getBridge().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            this::handleAuthResolution
        );
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        JSArray scopeArr = call.getArray("scopes");
        List<Scope> scopes = new ArrayList<>();
        if (scopeArr != null) {
            for (int i = 0; i < scopeArr.length(); i++) {
                String s = scopeArr.optString(i, "");
                if (!s.isEmpty()) {
                    scopes.add(new Scope(s));
                }
            }
        }
        if (scopes.isEmpty()) {
            scopes.add(new Scope("https://www.googleapis.com/auth/drive.file"));
        }

        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(scopes)
            .build();

        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener((AuthorizationResult authResult) -> {
                if (authResult.hasResolution() && authResult.getPendingIntent() != null) {
                    saveCall(call);
                    IntentSenderRequest intentSenderRequest = new IntentSenderRequest.Builder(
                        authResult.getPendingIntent().getIntentSender()
                    ).build();
                    intentSenderLauncher.launch(intentSenderRequest);
                } else {
                    resolveAuthResult(call, authResult);
                }
            })
            .addOnFailureListener((Exception e) ->
                call.reject("Google authorization failed: " + e.getMessage(), e)
            );
    }

    private void handleAuthResolution(ActivityResult result) {
        PluginCall call = getSavedCall();
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Google sign-in cancelled");
            return;
        }
        try {
            AuthorizationResult authResult = Identity.getAuthorizationClient(getActivity())
                .getAuthorizationResultFromIntent(result.getData());
            resolveAuthResult(call, authResult);
        } catch (Exception e) {
            call.reject("Failed to read Google authorization result: " + e.getMessage(), e);
        }
    }

    private void resolveAuthResult(PluginCall call, AuthorizationResult authResult) {
        String accessToken = authResult.getAccessToken();
        if (accessToken == null || accessToken.isEmpty()) {
            call.reject("No Google access token returned");
            return;
        }
        JSObject res = new JSObject();
        res.put("accessToken", accessToken);
        res.put("expiresIn", 3500);
        call.resolve(res);
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        Identity.getSignInClient(getActivity())
            .signOut()
            .addOnCompleteListener((task) -> {
                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            });
    }
}
