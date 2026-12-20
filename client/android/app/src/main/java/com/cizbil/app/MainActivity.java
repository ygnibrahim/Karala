package com.cizbil.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Capacitor 9: içerik ekranın kenarına kadar çizilir; çentik/durum çubuğu boşluğunu CSS'teki
        // env(safe-area-inset-*) değerleri bırakır.
        EdgeToEdge.enable(this);
    }
}
