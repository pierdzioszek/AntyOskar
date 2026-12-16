# AntyOskar
Twój elektroniczny kompan lurku. 
Karabin: notatki techniczne (karachan.org, silnik Mutsuba)

Źródło: archiwum frontendu (TypeScript) udostępnione 2026-12-16 oraz zapisane strony wątków. Aktualny skrypt: antyoskar.js (projekt nazywa się AntyOskar; „oskar” to w slangu karachana niechciany użytkownik; panel filtrów wklejany w Własny JS). Klucz localStorage został karabin_filters_v1, żeby nie zgubić ustawień.

Własny JS / CSS
Własny JS to new Function(code): odpala się raz przy starcie (przed initUX, więc przyciski .hideEntryBtn powstają dopiero później) i ponownie po „Zapisz" w ustawieniach (force). Skrypt musi sprzątać po poprzedniej instancji (window.__klCleanup) i nie zostawiać timerów.
Wymaga zaznaczonej opcji włączającej własny JS (userJsEnabled).
Własny CSS: @import jest wycinany.
Struktura strony
Board: .board > .thread#t<id>[data-board], po każdym wątku <hr>. Kreska należy do wątku PRZED nią: chowamy tylko nextElementSibling (strona robi tak samo).
OP: .thread > .postContainer.opContainer > .post.op. Treść .postMessage (uwaga na <br>, textContent je gubi), temat .subject, plik .file > .fileInfo > .fileText z końcówką (rozmiar, WxH, czas), miniatura a.fileThumb.video, ankieta div.pollBox (jest w statycznym HTML).
Przyciski [Ukryj] (.hideEntryBtn) tworzy JS strony; attachHideButtons szuka ich w .postInfo niezależnie od pozycji, więc przeniesienie nie powoduje dubli.
Znacznik bota statusu: #mutsuba-bot-status (nie ma go w źródłach frontendu). Posty bota: .botBadge ("[BOT]"), pole bot w PostJSON.
Pliki (zakazane pliki)
Markup: .file#f<postId>_0 > .fileInfo > span.fileText (Plik: <a href="/b/src/<ts>.jpg" download="nazwa.jpg">nazwa.jpg</a> (621.75K, 1039x1711[, 1m07s])) + button.inlineActionBtn.lightboxTriggerBtn[data-lightbox-url] (tworzy go JS strony, media.ts, jest przy każdym pliku, także w odpowiedziach) + a.fileThumb[.video][data-ext] z img[src=/b/src/thumb/<ts>.jpg|gif].
Nazwa na serwerze to timestamp uploadu, więc nie identyfikuje pliku. W DOM nie ma żadnego hasha (md5). Rozpoznajemy po tekście (rozmiar, wymiary[, czas]), opcjonalnie z nazwą oryginalną (download).
Handler ikony Lightboxa działa tylko przy włączonej opcji lightbox, a ikona powstaje po starcie własnego JS, dlatego przechwytujemy kliknięcie delegacją na document w fazie capture (preventDefault + stopImmediatePropagation).
Lista w localStorage (karabin_filters_v1, pole files: name, info, thumb, added). Ukrywa wątek tylko, gdy plik jest w pierwszym poście; pliki z odpowiedzi też można dodać do listy.
Ukrywanie „jak ręcznie” (natywne)
Strona trzyma ukryte wątki w localStorage.mutsuba_prefs: hiddenThreads["b:<id>"] = true i hiddenThreadTitles["b:<id>"] (temat — treść, do 80 znaków, ... na końcu). Z tego czytają: widok boardu (syncHiddenStateOnContainer: placeholder „Ukryty wątek #id [Pokaż]” lub hardHiddenThread, razem z <hr>), katalog (syncCatalogHiding, karty .thread.catalogCard[data-board][data-thread-id], id thread-<id>) i zakładka „Ukryte wątki” w ustawieniach.
Skrypt dopisuje wpisy bezpośrednio do tego JSON-a (reszta ustawień nietknięta) i wysyła window event mutsuba:prefs-changed; strona sama przerysowuje board i katalog. Listener motywu przy tym zdarzeniu tylko stosuje CSS użytkownika, nie uruchamia ponownie własnego JS.
Własność: karabin_filters_v1.auto = klucze ukryte przez skrypt, ignore = klucze odkryte ręcznie po naszym ukryciu (nie ukrywamy ich ponownie). Gdy filtr przestaje pasować, cofamy tylko wpisy z auto; ręczne ukrycia użytkownika zostają. Wpisy starsze niż 30 dni są czyszczone. Strona sama usuwa z listy wątki, których nie ma już w threads.json.
Gdy enableHiddenThreads jest wyłączone na stronie albo nie ma zapisanych ustawień, skrypt wraca do lokalnego ukrywania (klasa kl-hide).
Katalog: karta ma tylko .teaser (skrót treści, bez ankiety i bez wymiarów wideo; embed to .catalogBadge), więc w katalogu działają słowa i @karalinka, a reszta tylko pośrednio przez wpisy dodane na liście tematów.
Embedy YouTube i kanały
Markup: .file > .fileInfo > span.fileText (Embed: <a href="https://youtu.be/ID">tytuł</a>) + button.embedToggleBtn ([Powiększ]), .fileEmbed > iframe[src=youtube.com/embed/ID]. Brak .fileThumb, więc strona (bindThumbElements) nie dorabia ikony Lightboxa; skrypt dorabia ją sam (te same klasy i SVG viewBox 0 0 34 14), strona jej nie bindowała, bo wiąże tylko .fileThumb.
Filmik rozpoznajemy po ID (youtu.be, watch?v=, embed, shorts, live). Tytuł w nawiasie na końcu (np. „( Official Music Video )”) wygląda jak info pliku, więc fileSig pomija .file z .fileEmbed.
W HTML nie ma kanału. AttachmentJSON (core/types.ts) ma embed_url, embed_title, embed_author, embed_duration; skrypt pobiera /{board}/post/{postId}.json (jednorazowo na filmik, cache w localStorage karabin_ytcache_v1) tylko, gdy lista kanałów nie jest pusta lub użytkownik dodaje filmik. Nieweryfikowane na żywym API (Cloudflare blokuje sandbox), parsowanie jest defensywne (szuka embed_author rekurencyjnie).
AttachmentJSON.md5_hash? istnieje w typach: jeśli API publiczne go zwraca, można blokować pliki po hashu (dokładne duplikaty) zamiast po rozmiarze i wymiarach. Do sprawdzenia na żywo w /b/res/<id>.json.
Skróty klawiszowe i spoilery
Domyślny skrót dodawania zaznaczenia do słów: Ctrl+Shift+X (wolny w Chrome i Edge wg ich list skrótów; w Firefoksie w polach tekstowych zmienia kierunek tekstu, ale skrypt go przechwytuje). Strona sama używa tylko Alt+litera (BBCode w polu posta, bez Shift) i Ctrl+F w trybie chunków. Unikać Ctrl+Alt (AltGr = polskie znaki) i Alt+Shift (przełączanie układu klawiatury w Windows).
Skróty zapisywane po e.code (niezależnie od układu), w karabin_filters_v1.keys; zmiana w panelu (sekcja „Skróty klawiszowe”, nagrywanie klawiszy, Esc anuluje, Backspace wyłącza).
Spoiler w poście to <s>tekst</s>; textContent obejmuje go, więc filtr słów go widzi, a zaznaczenie z spoilerem też trafia na listę. Fraza ze spacjami dopasowuje się jako całość (białe znaki w tekście i frazie są ujednolicane).
Okno komentarza (rozciąganie)
Formularz: form#postform > table.postForm#postForm > tr > td.formLabel + td. W komórce komentarza: div.bbcodeBar (SSR), potem <textarea name="com" cols="40" rows="5">. Strona (attachBBCodeBar) szuka paska jako previousElementSibling textarei, więc textarei NIE wolno opakowywać w inny element.
Natywny uchwyt (resize) daje tylko pion; skrypt ustawia resize:none i dokłada własny div.kl-grip w prawym dolnym rogu (komórka dostaje position:relative).
Tabela formularza jest wyśrodkowana, więc przeciągnięcie o dx dodaje 2·dx do szerokości tabeli i textarei: okno rośnie po równo na boki, a uchwyt zostaje pod kursorem. Wysokość rośnie o dy. Szerokość ograniczona do okna przeglądarki (−24 px), nie węższe niż domyślnie.
Zapis w karabin_filters_v1.form = {ex, h} (dodatkowa szerokość, wysokość); ponownie stosowane przy zmianie rozmiaru okna. Dwuklik w uchwyt = rozmiar domyślny. Wyłączenie funkcji przywraca oryginalne style inline (stash/unstash).
Tymczasowe odkrycie i wyjątki (oko)
Napis na dole panelu („Ukryto na tej stronie: N (…)”) jest przyciskiem. Klik = tryb odkrycia (tylko w pamięci, po odświeżeniu znów ukryte): wątki ukryte przez skrypt wracają, z ramką i powodem (html.kl-reveal + .kl-hide), a przy każdym pojawia się oko .kl-eyebtn za [-] na pasku posta. W trybie „jak ręcznie” na czas odkrycia wpisy zdejmujemy z hiddenThreads strony (i z S.auto), a przy ponownym kliknięciu evaluate dopisuje je znowu.
Oko = wyjątek (biała lista): karabin_filters_v1.ignore[“b:<id>”] = {t, w:1} (wpisy w czyszczone po 180 dniach, zwykłe po 30). Wątek z wyjątkiem dostaje data-kl-exc, nie jest ukrywany i w trybie odkrycia ma zaznaczone oko (ponowny klik cofa wyjątek). Ten sam ignore obsługuje ręczne odkrycie wątku na stronie.
W katalogu nie ma pasków postów, więc oka tam nie ma (wyjątki ustawia się na liście tematów).
Ukryte deski na pasku
Skrypt dopisuje do ostatniej grupy #menu .navGroup linki a[data-short] dla /элита/, /test/, /wykop/ (przed zamykającym ]). Strona liczy dymki .haze (nowe posty) dla każdego a[data-short] z /notify.json, więc działają tylko, jeśli serwer podaje te deski w notify.json (do sprawdzenia na żywo).
Zdarzenia (window)
mutsuba:posts-added (detail.nodes; page loader wysyła nowe .thread, wątek wysyła posty), mutsuba:chunk-restored, mutsuba:prefs-changed.
Pasek i panele
Ikony: #menu .navUtility > a.navIconBtn > svg.navIcon + span.navIconLabel (kolor idzie z CSS motywu, ikony używają currentColor).
„Obserwowane": aside#thread-watcher (.watcherHeader, .watcherBody), fixed, przeciągalny i przypinalny. Klasy na <html>: watcher-hidden, watcher-panel-hidden.
Zmienne motywu: --bg-post --text-color --border-color --box-border --link-color --link-hover --box-header-bg --box-header-text. Zmiana stylu podmienia <link id="theme-css"> (zdarzenie load).
Maskotka
.mascot (<karalinka-3d>, film div.mascot, canvas.mascotCanvas). CSS tylko ukrywa. Opcja showMascot (Ustawienia → Maskotka) w ogóle jej nie montuje (bez pobierania modelu 3D). Decyzja użytkownika: maskotkę wyłączamy opcją strony, w panelu filtrów jej nie ma.
Natywne ukrywanie i API
Ukryte wątki: localStorage.mutsuba_prefs.hiddenThreads["b:<id>"] = true, plus hardThreadHiding. Katalog (.catalogCard) dzieli tę listę. Wpisy czyści ustawienia przez /{board}/threads.json. Nie używamy (wpisy są trwałe).
API: /{board}/threads.json (no, time, bumped, last_modified, replies, images), /{board}/res/{id}.json (posty: poll, files[] z width/height, bot, com), /{board}/post/{id}.json. Z Cloudflare: przeglądarka przechodzi, fetch z sandboxa nie.
core/devmark.ts to odcisk przeglądarki do blokad, bez związku z filtrami.
Nierozwiązane / pomysły
Tło z „łysiakiem" w stylu testorange (nieznany selektor, trzeba Zbadaj na body/html).
Katalog: karty nie mają danych o ankiecie ani wideo.
Pomysły: filtr postów bota (.postContainer:has(.botBadge)), filtr po liczbie odpowiedzi (threads.json), eksport/import ustawień panelu.
## Nierozwiązane / pomysły
- Tło z „łysiakiem" w stylu testorange (nieznany selektor, trzeba Zbadaj na `body`/`html`).
- Katalog: karty nie mają danych o ankiecie ani wideo.
- Pomysły: filtr postów bota (`.postContainer:has(.botBadge)`), filtr po liczbie odpowiedzi (threads.json), eksport/import ustawień panelu.
