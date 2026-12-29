# pixel-panel

Panel aktywności do Claude Code, który stoi obok rozmowy. Od razu widać, ile kontekstu zostało, jak stoją limity i co robią agenci.

![Pikselowy las rośnie razem z kontekstem, a lis truchta, kiedy Claude pracuje](docs/las.svg)

Kontekst jest tu lasem. Kolorowe drzewa to miejsce już zajęte, a blade zarysy to wolne. Lis biegnie do przodu, gdy rozmowa rośnie, truchta, kiedy Claude pracuje, i siada, kiedy skończy.

<img src="docs/panel.png" alt="Panel w spoczynku i podczas pracy agentów" width="750">

*Podgląd z przykładowymi danymi.*

## Co pokazuje

- **Kontekst:** ile tokenów jest zajętych z całego okna, np. `345 120 / 1 000 000`, i co je zajmuje.
- **Limity:** 5-godzinny i tygodniowy, z czasem do resetu. Jeśli w obecnym tempie limit skończy się wcześniej, panel o tym uprzedza.
- **W tle:** ilu agentów i ile poleceń teraz działa oraz ile tokenów agenci zużyli dzisiaj. Przy każdym agencie jest model, poziom rozumowania, jego tokeny i to, co właśnie robi. Kliknięcie otwiera jego rozmowę. Polecenia, symulacje i inne procesy mają osobną listę.
- **Zakończone:** osobna sekcja na dole, podzielona na dni, z tokenami każdego agenta i sumą dnia. „Pokaż wszystkie” rozwija całą listę.
- **Środowisko:** Remote Control, folder, gałąź i zmiany w git, model i tryb uprawnień.
- **Skróty:** przyciski do okienek Zmiany, Terminal i Zadania.

## Instalacja

**Aplikacja Claude (Windows i macOS).** W zakładce Code kliknij **+** obok pola wiadomości, potem **Plugins** i **Add marketplace**. Wpisz `nequs96/pixel-panel`, a następnie kliknij **Add plugin**.

**Claude Code w terminalu.** Wpisz poniższą linijkę, potwierdź dodanie źródła klawiszem `y` i wybierz zakres:

```
/plugin install pixel-panel --marketplace nequs96/pixel-panel
```

**Powłoka, także PowerShell:**

```
claude plugin install pixel-panel --marketplace nequs96/pixel-panel
```

Potem zacznij nową rozmowę i wpisz `/panel`.

## Używanie

`/panel` otwiera panel, a wpisane drugi raz go zamyka. Zostawiony otwarty wraca w nowej rozmowie przy pierwszej wiadomości.

Listy zwijasz i rozwijasz kliknięciem w „Agenci”, „Polecenia” i „Zakończone”. Rozmowa klikniętego agenta otwiera się w głównym oknie, a jeśli aplikacja jej nie pokaże, w samym panelu.

Tokeny agenta to tekst wysłany mu pierwszy raz i to, co sam napisał. Ponowne odczyty z pamięci podręcznej nie są liczone. Dni i sumy dotyczą bieżącej rozmowy.

## Gdzie działa

| Gdzie | |
| --- | --- |
| Zakładka Code w aplikacji Claude, Windows i macOS | tak |
| Claude Code w terminalu | tak, ze zwykłymi paskami zamiast lasu |
| Sesje WSL i SSH w aplikacji | nie, mody tam nie działają |
| Zakładka Chat | nie, mody tam nie działają |

Na Windowsie panel rozumie ścieżki w stylu `C:\projekty\strona` i liczy polecenia z basha oraz z PowerShella. Testy uruchamiają się na Windowsie, macOS i Linuksie przy każdej zmianie. Wygląd w samej aplikacji był dotąd sprawdzany tylko na macOS.

Napisy w panelu są po polsku.

## Prywatność

Panel sam nie łączy się z siecią i niczego nie wysyła. Pokazuje dane, które Claude Code i aplikacja już mają, a zapamiętuje tylko własne ustawienia, np. czy był otwarty.

## Rozwój

```
claude plugin validate .
claude plugin test .
node tools/preview.cjs
```

Ostatnie polecenie rysuje cały panel w przeglądarce, pod adresem `http://127.0.0.1:8766`. Potrzebuje TypeScriptu: weźmie go z zainstalowanego VS Code albo po `npm install --no-save typescript`.

## In English

An activity panel for Claude Code that sits beside the chat. It shows how full the context window is (as a pixel forest that grows with the conversation), your 5-hour and weekly limits, running agents with their model, reasoning effort and tokens, finished work by day, background commands, and the session's environment. It works in the Code tab of the Claude app on Windows and macOS, and in the terminal with plain bars. The interface is in Polish.

To install it, run this in Claude Code and then type `/panel` in a new session:

```
/plugin install pixel-panel --marketplace nequs96/pixel-panel
```
