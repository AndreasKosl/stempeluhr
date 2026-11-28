package io.github.andreaskosl.stempeluhr;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Lokales Plugin (kein npm-Paket) – muss vor super.onCreate registriert werden
        registerPlugin(StempelPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
