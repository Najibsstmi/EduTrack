# Transit PBD

Aplikasi Vite berasingan untuk `transitpbd.cikgustem.com`. Sambungan production kini memuatkan empat guru sebenar; halaman pentadbir tersedia di `/admin.html`. Login pentadbir, pengaktifan PIN dan kelulusan kurikulum diperlukan sebelum penggunaan pentaksiran. Aliran dan ujian keselamatan dijalankan terhadap Supabase/PostgREST setempat dengan data rekaan; aliran pentaksiran production penuh masih belum disahkan.

Audit baca sahaja menemui polisi EduTrack sedia ada yang terlalu terbuka untuk profil murid dan kebenaran perubahan peranan pengguna. Pengguna tidak membenarkan perubahan polisi production tetapi kemudian meminta sambungan sebenar diteruskan. Risiko EduTrack masih belum dibaiki; pentadbiran Transit turut dikunci kepada allowlist ID akaun Auth dalam `TRANSIT_ADMIN_PROFILE_IDS`. Perincian dan batasan ada dalam `TRANSIT_PBD_AUDIT.md`.

Untuk pembangunan: `npm install` dalam `transit-pbd`, kemudian `npm run dev`. Vite sahaja tidak menjalankan fungsi dalam `api/`; halaman login akan memaparkan sambungan tidak tersedia. Pengguna telah memasukkan kurikulum Sains Tingkatan 5 sebagai draf di production; ia belum diaktifkan.

Build: `npm run build --prefix transit-pbd`. Untuk deployment berasingan kemudian, gunakan root directory `transit-pbd` dan konfigurasi binaan tersendiri. Jangan gunakan data production untuk ujian.

## Pangkalan data pembangunan

Jalankan `npm install` dalam direktori `transit-pbd`, kemudian `npm run db:setup`, `npm run db:check`, `npm run db:test` dan `npm run test:flow`. PGlite menyimpan pangkalan data setempat dalam `transit-pbd/.local-dev/db`, yang dikecualikan daripada Git. Skrip menyediakan dua sekolah, dua guru dan dua murid rekaan; ia tidak bersambung ke Supabase. Menjalankan setup berulang tidak memadam data ujian sedia ada. `db:test` dan `test:flow` menggunakan pangkalan data sementara yang berasingan.

Schema ini hanya model minimum berdasarkan metadata EduTrack, bukan salinan lengkap Supabase atau migrasi sebenar. Semakan pertanyaan setempat bukan bukti keselamatan RLS, Supabase Auth, Edge Functions atau pengasingan aplikasi. Semua itu masih memerlukan ujian integrasi pada persekitaran yang menyokong Supabase sebelum production.

## Pelaksanaan dan rollback

- Sahkan profil guru, tugasan kelas sebenar dan versi kurikulum. Jalankan migrasi Transit dan skrip padanan yang telah disemak pada persekitaran ujian Supabase dahulu. Jangan jalankan skrip padanan berdasarkan variasi nama sehingga identiti disahkan.
- Projek deployment berasingan menggunakan root `transit-pbd`; rujuk `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` dan `TRANSIT_PIN_PEPPER` hanya untuk server. Pemboleh ubah `VITE_` mesti mengandungi URL dan anon key sahaja.
- `TRANSIT_ENABLED` mesti kekal `false` sehingga ujian, pemadanan dan semakan keselamatan selesai. Selepas deployment diluluskan, mengubahnya kembali kepada `false` dan mendeploy semula menutup API tanpa memadam rekod. Kekalkan backup, pangkalan data, sejarah dan fungsi sedia ada; jangan rollback dengan memadam jadual.
- Pentadbir sekolah mengesahkan identiti guru secara bersemuka sebelum mengeluarkan kod pengaktifan sekali guna. Guru menetapkan PIN baharu; kod tamat dalam 30 minit. Kurikulum import bermula sebagai draf dan memerlukan perbandingan DSKP serta pengesahan pentadbir sebelum digunakan.

Lihat `../TRANSIT_PBD_AUDIT.md` untuk keputusan audit, prasyarat integrasi dan status pembangunan.
