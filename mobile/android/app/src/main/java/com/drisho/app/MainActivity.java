package com.drisho.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DrishoStoragePlugin.class);
        registerPlugin(DrishoGoogleAuthPlugin.class);
        registerPlugin(DrishoKeystorePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
