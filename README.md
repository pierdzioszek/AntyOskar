# AntyOskar

**AntyOskar – twój elektroniczny kompan lurku.**

Jeden skrypt dla [karachan.org](https://karachan.org), który dodaje panel filtrów i drobnych ulepszeń interfejsu. Działa w całości w Twojej przeglądarce, wklejony w ustawieniach strony jako **Własny JS**. Nie wymaga żadnych dodatków ani instalacji.

(„Oskar” w slangu karachana to niechciany użytkownik, mniej więcej to samo co grifter.)

## Instalacja

1. Otwórz ustawienia strony i zakładkę **Własny CSS / Własny JS**.
2. Zaznacz opcję włączającą własny JS.
3. Wklej całą zawartość pliku [`antyoskar.js`](antyoskar.js) w pole **Własny JS** (to jedyny potrzebny skrypt, zastępuje poprzednie wersje).
4. Kliknij **Zapisz**.

Na prawym końcu górnego paska pojawi się ikona AntyOskara. Kliknięcie otwiera panel w kolorach strony, który można przeciągać, zwijać i zamykać. Aktualizacja to wklejenie nowej wersji w to samo miejsce i **Zapisz**.

## Funkcje

Każdą funkcję można osobno włączyć i wyłączyć w panelu. Ustawienia zapisują się w przeglądarce (`localStorage`).

### Ukrywanie wątków

Filtry sprawdzają pierwszy post wątku na liście tematów.

- **Wątki z ankietą**: chowa tematy, które zaczynają się od ankiety.
- **Pionowe wideo (typu TikTok)**: chowa tematy z pionowym wideo w pierwszym poście. Próg proporcji (wysokość / szerokość) da się ustawić.
- **Wątki zaczynające się od @karalinka**: chowa tematy, które zaczynają się od wzmianki bota.
- **Słowa zakazane**: chowa tematy z danym słowem, frazą (kilka słów jako całość) albo wyrażeniem regularnym `/wzór/i` w treści lub temacie. Spoilery też są sprawdzane. Opcje: tylko całe słowa, ignorowanie polskich znaków. Lista ma pole z plusem, małe oko (wyłącza słowo na chwilę, bez usuwania go z listy) i ✕ (usuwa).
- **Dodawanie słów skrótem**: zaznacz tekst i naciśnij skrót (domyślnie `Ctrl+Shift+X`), a fraza trafi na listę. Skróty zmienisz na dole panelu.
- **Zakazane pliki**: ikona obrazka przy pliku (zamiast Lightboxa) dodaje go do listy, a wątki z takim plikiem znikają. Miniatury na liście są zasłonięte okiem, dopóki w nie nie klikniesz. Plik rozpoznawany jest po rozmiarze i wymiarach (opcjonalnie też po nazwie), bo strona nie podaje hasha.
- **Zakazane filmiki (YouTube)**: ta sama ikona przy embedach dodaje filmik do listy. Można też blokować całe kanały (po nazwie kanału; oko i ✕ działają jak przy słowach).
- **Ukrywaj jak ręcznie**: wątki z filtrów trafiają do natywnej listy „Ukryte wątki” w ustawieniach strony i znikają też z katalogu, tak jakbyś kliknął `[-]`. Wątków, które sam odkryjesz, skrypt nie ukrywa ponownie.

### Tymczasowe odkrywanie i wyjątki

Napis na dole panelu („Ukryto na tej stronie: 12 (wideo 10, ankiety 1, @karalinka 1)”) jest klikalny.

- Pierwsze kliknięcie tymczasowo pokazuje ukryte wątki, z ramką i powodem ukrycia. Przy każdym pojawia się małe oko za przyciskiem `[-]`.
- Kliknięte oko oznacza **wyjątek**: taki wątek nie będzie już ukrywany przez filtry (zapamiętywane na pół roku).
- Drugie kliknięcie w napis ukrywa wątki z powrotem, poza wyjątkami. Ponowne kliknięcie oka cofa wyjątek.

### Wygląd strony

- **Znacznik „Karalinka: online”**: chowa plakietkę ze statusem bota.
- **Banner na górze**: chowa losowy banner i nie wczytuje go.
- **Ukryte deski na pasku**: dodaje `/элита/`, `/test/` i `/wykop/` na końcu listy desek.
- **Pasek działów: same nazwy**: usuwa „Ogólne:”, „Tematyczne:”, „Inne:” i nawiasy, z równymi odstępami.
- **`[-]` zamiast `[Ukryj]`**: przenosi przycisk ukrywania wątku na koniec paska posta i skraca go.
- **Rozciągane okno komentarza**: uchwyt w rogu okna pisania poszerza je na boki (równo z obu stron, okno zostaje wycentrowane) i w dół. Dwuklik w uchwyt przywraca domyślny rozmiar.

## Ograniczenia

- Filtry działają na listach tematów (strona działu, katalog), nie wewnątrz otwartego wątku. W katalogu działają tylko słowa i `@karalinka`, bo karta wątku ma tylko skrót treści.
- Blokowanie kanałów YouTube korzysta z nazwy kanału, którą podaje serwer strony. Nazwa musi być identyczna.
- Dymki z liczbą nowych postów przy ukrytych deskach zadziałają tylko wtedy, gdy serwer podaje te deski w `/notify.json`.
- Skrypt był testowany na odtworzonej strukturze strony. Jeśli po zmianach na karachanie coś przestanie działać, zgłoś to w Issues.

## Dla zaawansowanych

Nowe funkcje dopisuje się jako kolejne obiekty w tablicy `FEATURES` (opis w nagłówku pliku): `filter` (ukrywanie wątków), `css`, `on` / `off` / `nodes` (zmiany w DOM). Klucz `localStorage` to `karabin_filters_v1` (nazwa ze starych czasów, żeby nie zgubić ustawień).
