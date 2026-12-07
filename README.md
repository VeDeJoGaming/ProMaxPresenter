# ProMax Presenter

Windows presentation software for worship meetings. Version 1.4 adds quick opening, song favorites, an indexed Bible reader, explicit group Bible sharing, operator notes and meeting checks.

## Install

Download the published installer from [GitHub Releases](https://github.com/VeDeJoGaming/ProMaxPresenter/releases/latest). Locally built installers are in `dist/`. Node.js is not needed. Existing installations can use **Update** after a release is published. Close the presentation window before updating.

Your songs, folders, imported Bible and media stay local. This development branch includes **29 motion backgrounds and 12 still artwork families**, including Paint Sweeps, Winter Reverie, Stellar Awakening, Empty Tomb, Three Crosses and Bethlehem Night. Open **Look & feel → Browse backgrounds** to search, filter categories, star favorites and compare backgrounds with sample lyrics. The procedural families have A/B/C looks; the two recolorable artwork families use manual material colors. No separate visual download is needed.

## Features

- **Ctrl+K** searches song titles and lyrics, meetings, imported Bible references/text, local videos, PowerPoint and saved YouTube links. Use the content filters to narrow results. Bible results open their chapter with the verse marked; media opens for preparation. Opening a result keeps the live cue unchanged.
- Personal song favorites: mark the selected song with **☆ Favorite** and use **★ Favorites** to filter the library.
- Operator notes for meetings and individual running-order items save automatically, support undo/redo and stay off the presentation screen.
- **Running sheet** adds a planned start time and minutes per item, shows timings in the sidebar and exports a PDF or plain text. Missing durations leave later start times unknown. Operator notes are excluded from export until explicitly selected; switch between whole-meeting and selected-item notes in the notes panel.
- Alphabetical Norwegian song ordering and automatic cleanup of empty, inactive drafts; song order in meetings stays as arranged.
- Search song titles and lyrics in the library and meeting picker; title matches come first, with lyric excerpts and support for accents and Nordic letters.
- **Check meeting** checks the running order for missing songs, ungenerated slides, missing video files and local PowerPoint slide images; flags online YouTube entries and offers undoable replacements or slide generation without changing the live cue.
- Meeting folders and running orders with songs, Bible passages, text, video, YouTube and PowerPoint; drag/drop, undo/redo and automatic saving.
- **Ta med møtet** exports the selected meeting as a local `.promaxmeeting` file. **Åpne møtepakke** adds a separate copy, including referenced songs, prepared slides, local videos, and PowerPoint slide images. No PowerPoint installation is needed to show those images. Online or missing items are flagged. Operator notes are opt-in, import does not publish songs to shared groups, and neither operation changes the live output. Global settings, global backgrounds and editable PPTX files are not included.
- **LIVE / BLACKOUT / FROZEN** marks the meeting item actually cued to an open presentation display, independently of the item currently selected for preparation. The mark stays with the correct occurrence when a song appears more than once; output off clears the live marks. **Open live item** returns to its meeting and workspace while keeping the presentation unchanged.
- Live controls: **Clear** removes the active foreground cue and keeps only the configured background. **Freeze** (F7) holds the audience image while you prepare or advance the next cue in preview; **Unfreeze** takes the preview. **Blackout** (Ctrl+B / F6) stays black until **Restore**, even when changing cues. For online YouTube, Freeze becomes available after a live frame is ready; the same native player is held in place, so prepare another online video after releasing it.
- A meeting song can use its own slide order: select the entry and choose **Sangrekkefølge** (also available by right-click). Add or repeat slides and sections without editing the source song. While it is live, edits to the order apply the next time you deliberately show a slide.
- Right-click (or Shift+F10) on songs, meetings, slides and media for relevant actions. Text fields and embedded player controls keep their native menu. YouTube details and the operator preview have close buttons that do not stop the live video.
- **Open live song** returns to a song cued directly from the library. Reopening the actual live song keeps its slide position so Next continues from there; browsing and returning preserve blackout and the current output.
- **Poengtelling** is a local entertainment scoreboard with three teams by default and 2–64 teams, editable names/title, configurable point steps, negative scores, direct totals, tied ranks, optional leader-first display, safe reset/removal and undo/redo. Scores save across restarts. **Vis poengtavle** cues it to preview/output; edits update it while live and preserve blackout. For a quiz round, choose **Hold tilbake poeng** before entering scores. The audience keeps the previous totals. **Avslør** updates one changed team at a time, lowest new total first. **Avslutt runden** returns to immediate updates. Preparing scores while another cue is live keeps that cue unchanged.
- Song sections, slide editing, keyboard shortcuts, quick text, countdown, PDF and blackout.
- Generate slides keeps custom shortcuts and IDs for unchanged content, even after insertion or reordering. The live position follows a retained slide; regeneration keeps the current cue unchanged. Unique text can also retain its identity after a section rename.
- Countdowns can pause and resume from the exact remaining time. Blackout keeps their phase; choosing another live cue stops the countdown so it cannot overwrite that cue later.
- Enter and Space activate focused preparation buttons and file pickers. Enter on a selected slide card presents it; Space outside controls advances slides or pauses/resumes the active video.
- Indexed Bible search, full chapter context, previous/next chapter navigation across books, Shift-click range selection and Clear selection; local video library and native YouTube preview/output.
- Local video transport shows elapsed/remaining time with a seek bar, keyboard seeking and ten-second jumps. Seeking preserves pause and blackout; clips stay at the end until **Replay** is chosen. Preview audio stays muted.
- PowerPoint import through installed Microsoft PowerPoint on Windows. Picture placement and resizing preview immediately; successive picture edits are saved together in the background. Use the arrow keys for fine placement, Shift for larger steps, and Alt during a drag to ignore alignment guides. The final preview is rendered by PowerPoint.
- Native fullscreen presentation on the selected external screen. Use **Extend displays** in Windows, select the screen in Settings and press **Presentation off** to open output.
- Built-in offline motion backgrounds, custom media, and A/B/C looks, palettes and section-following for the original procedural styles.
- Full backup/restore in Settings, including IndexedDB media and converted presentations. Update backups also preserve meeting folders and all presentation settings.
- Recovery writes are serialized and retryable. Closing the app captures the latest edits; native recovery can preserve them even when browser storage is full. If both rolling recovery files are damaged, the newest valid retained snapshot is used and remains editable.
- Optional invitation-only shared song library and explicit Bible sharing without accounts. Choose Off, Receive only, or Receive & share. Receive & share automatically uploads all own songs and edits on sync, including new songs and named drafts; received songs and unshared songs from meeting packages stay local.

The app retains the stable application identity and profile folder (`ProMax Presenter`, `com.promax.presenter`). When an early reduced GitHub library and an original recovery copy coexist, songs from both and the original meeting folders are reunited. Keep backups before migrating between computers. Installation cannot recover data that is absent from that computer.

## Development

Prepared meeting text and Bible slides have an **Edit** button in the card footer. Select the footer and press **F2** to use the same editor. Changes save automatically; **Close** keeps the changes and **Show slide** explicitly updates the presentation. Editing, undo and redo preserve the current live cue. Run `node test/prepared-slide-editing-desktop.cjs` (optionally followed by an installed executable path) for an isolated hidden native regression check.

In any song or prepared text/Bible slide editor, **Legg til / bytt bilde** selects a picture for that slide and **Fjern bilde** removes it. Pictures are fitted without cropping, resized to at most 1600 pixels and embedded as WebP for offline storage. The caption stays editable; returning to an ordinary slide restores its normal text layout. Regenerating unchanged song slides retains their pictures.

```sh
npm ci
npm test
npm run test:desktop
npm run test:shared
npm run test:visuals
npm run test:backup
npm start
```

`npm run verify` exercises native output and the original feature suite on a Windows desktop with Microsoft PowerPoint. Tests use separate profiles. The shared-library test covers three computers, including restoring the owner's access and downloading their own previously shared songs. `npm run start:browser` serves the browser UI at localhost:4173; native display, updater and shared-group access require the desktop app.

`npm run dist:release` builds a Windows installer with the GitHub update feed and all backgrounds. A version increase on `main` triggers a verified release; manually dispatched builds produce drafts. See [PUBLISERING.md](PUBLISERING.md).

Private libraries, app profiles, transfer packages, tokens and imported Bible texts must never be committed or bundled. [SHARED-LIBRARY.md](SHARED-LIBRARY.md) documents group sharing. [ORIGINAL-FEATURES.md](ORIGINAL-FEATURES.md) preserves the original feature guide.

### Gjett prisen

Åpne **Gjett prisen** i arbeidsflaten, eller **Add content → Gjett prisen** i en møtemappe. Skriv varenavn og riktig pris, legg eventuelt til en beskrivelse (maks 200 tegn) og et bilde og velg **Lag lysbilder**. Hver vare får et spørsmål og en fasit på neste lysbilde. Prisene vises først på fasiten. Velg **Rediger varer og priser** for å endre konkurransen senere. Kladden lagres lokalt, og ferdige konkurranser lagres med møtemappen og fungerer offline. Forberedelser og oppdateringer endrer ikke gjeldende live-bilde.
