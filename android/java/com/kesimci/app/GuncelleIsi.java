package com.kesimci.app;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.os.Build;
import android.util.Log;

/** Arka planda düzenli çalışır: yeni sürüm varsa kurar, kuramayacaksa bildirir. */
public class GuncelleIsi extends JobService {
    @Override
    public boolean onStartJob(JobParameters p) {
        new Thread(() -> {
            try {
                Guncelleme.Surum s = Guncelleme.bul(this);
                if (s != null) {
                    // Kurulum uygulamayı kapatır. Açıksa içindeki kaydedilmemiş ölçüler gitmesin diye kişiye sorulur.
                    // Sessiz kurulum Android 12 ister; "bu kaynaktan yükle" iznini kişi ilk güncellemede verir.
                    boolean sor = AnaEkran.acik() || Build.VERSION.SDK_INT < 31 || !getPackageManager().canRequestPackageInstalls()
                            || Guncelleme.ayar(this).getInt("elle", 0) == s.no;
                    if (sor) Guncelleme.hazirBildir(this, s.no); else Guncelleme.kur(this, s);
                }
            } catch (Exception e) { Log.w("Kesimci", "Güncellemeye bakılamadı: " + e); }
            jobFinished(p, false);
        }).start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return false; }
}
