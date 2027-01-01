package com.kesimci.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.util.Log;
import android.widget.Toast;

/** Kurulumun sonucunu ve "uygulama güncellendi" haberini alır. */
public class GuncelleAlici extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction())) {
            Guncelleme.zamanla(c, true);
            Guncelleme.bildir(c, "Kesimci güncellendi", "Yeni sürüm kuruldu. Açmak için dokunun.", false);
            return;
        }
        int durum = i.getIntExtra(PackageInstaller.EXTRA_STATUS, Integer.MIN_VALUE), no = i.getIntExtra("surum", 0);
        if (durum == Integer.MIN_VALUE || durum == PackageInstaller.STATUS_SUCCESS) return;
        if (durum == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent onay = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (AnaEkran.gorunur() && onay != null) {
                c.startActivity(onay.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return;
            }
            // Arka plandan onay ekranı açılamaz; bildirime dokununca yeniden başlatılır
            Guncelleme.birak(c, i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1));
        } else {
            Log.w("Kesimci", "Kurulamadı: " + durum + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            if (AnaEkran.acik()) {
                if (durum != PackageInstaller.STATUS_FAILURE_ABORTED)
                    Toast.makeText(c, "Güncelleme kurulamadı.", Toast.LENGTH_LONG).show();
                return;
            }
        }
        Guncelleme.ayar(c).edit().putInt("elle", no).apply();
        Guncelleme.hazirBildir(c, no);
    }
}
