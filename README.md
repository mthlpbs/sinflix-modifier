# Sinflix Modifier

A userscript that enhances the SinFlix drama index and its download pages with rich media previews, compact corner controls, organized settings, multi-source ratings, intelligent MyDramaList matching, and quality-based download tools.

**Author:** [mthlpbs](https://greasyfork.org/en/users/1490967-mthlpbs) · **License:** MIT · **Latest Version:** 26.11.15

---

## 🌟 Key Features

### 🎬 Immersive TheMovieDB (TMDb) Drama Modal
With TheMovieDB enabled in Settings, clicking a drama title opens one scrollable media popup with artwork, genre and status chips, all available ratings, trailer/search/copy actions, overview, cast, details, images, episodes, and downloads. TheMovieDB remains disabled by default.

With TheMovieDB disabled, titles open a compact action popup in the same slate style: Google, MyDramaList, and IMDb searches, Copy title, and Copy MDL link. Link copying matches the title and release year directly on MyDramaList and needs no TMDb credentials. Drama titles have no underline; keyboard focus remains visible.

- **Prototype-inspired layout**: A lighter slate surface, circular controls, pill actions, rounded cast portraits, and in-view copy confirmations.
- **Responsive and keyboard accessible**: Native dialog focus handling, Escape and outside-click dismissal, reduced motion, and ratings that fit narrow screens.
- **Clear popup backgrounds**: A subtle artwork tint at the top, with no backdrop blur. Overview and biography use readable native dialogs; the action popover and text dialogs dismiss when you click outside or press Escape.
- **Scores & Ratings**:
  - **Rotten Tomatoes**: Tomatometer score, Audience popcorn score (`🍿`), and direct link.
  - **IMDb**: Official IMDb star rating and link.
  - **TheMovieDB**: Animated circular user score ring.
- **Cast & Crew Directory**: High-res portraits with character names. Clicking any actor reveals their full bio, age, birthplace, and separated TV/Movie filmography with complete back-navigation.
- **Trailer Player**: Pop-up embedded YouTube trailer modal.
- **Episode and image dialogs**: Matching slate surfaces, keyboard navigation, next/previous controls, and outside-click dismissal. Images include an Open original action.
- **Smart MyDramaList (MDL) Matching**:
  - Advanced title similarity with **strict release year priority** (giving heavy weighting to release year to accurately disambiguate similarly titled dramas).
  - Visible Google, MyDramaList, and copy-link buttons alongside the trailer action.
- **Multi-Season TV Protection**:
  - Automatically identifies TV shows with 2 or more seasons.
  - Blocks single-season direct link copying with an informative prompt.
  - Redirects the "Visit site" action directly to MyDramaList search results so you can select the exact season you need.
- **Direct Download Sources**:
  - A compact **View downloads on page** action closes the preview and returns to that drama’s listing, including the exact clicked occurrence when a title appears in multiple sections.
  - The title receives focus and one brief highlight that clears automatically. Reduced-motion preferences are respected.
  - Movie previews never borrow links from the drama index; external searches remain available.
  - One **Download Link Style** controls original, generated, and later-added download links, paste links, and BuzzHeavier downloads: New Tab, Popup Window, or Same Page. Changes apply immediately, with no separate BuzzHeavier override.
  - BuzzHeavier reserves its popup during the click before resolving the direct URL, avoiding popup blocking after the asynchronous request.
  - Missing links show an empty state with Dramaday and Ext.to search options.
- **Korean-Only Recommendations**: "More Like This" carousel filtered strictly for Korean releases only with high-quality posters (English and other foreign language content are completely excluded).

---

### 🔑 TheMovieDB API Credentials Setup
To protect your privacy and ensure reliable quota, default testing keys are not bundled. You can easily connect your own free TMDb account:

1. **Create an account**: Sign up for free at [themoviedb.org](https://www.themoviedb.org/).
2. **Get your API key**: Navigate to [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) and request an API key (or copy your existing credentials).
3. **Save in Settings**:
   - Hover or click the **corner dot**, then choose the **Settings gear** (or click **"Open Settings"** inside the drama modal).
   - Under the **TheMovieDB** section, enable the **"Enable TheMovieDB"** switch.
   - Paste either your **API Read Access Token (v4 auth)** or **API Key (v3 auth)**.
   - Click **"Save Credentials"** (or press Enter) to immediately persist your keys.
   - Your credentials are safely stored across both userscript storage (`GM_setValue`) and `localStorage` for maximum reliability across page refreshes.

---

### Corner Controls & Settings
- A small top-right dot reveals Settings and SinFlix Chat in one capsule on hover, keyboard focus, or tap.
- A separate settings popup organizes General, Links & downloads, Drama actions, TheMovieDB, Download hosts, and About into sidebar sections.
- **Show host names for download links** is enabled by default for drama download listings. It keeps short domains such as `x.gd` and `0g.gg` and preserves explicit labels such as PrivateBin. Introduction, Useful Scripts, and Side Project links keep their original text. Disable it to restore full URLs without changing destinations.
- Per-title orange Side Project notes appear behind an info icon at the end of the download row. Hover, focus, or tap to read the original note; Escape or an outside click dismisses it. Section-wide notices stay visible.
- Settings close with Escape, the close button, or an outside click, while preserving saved preferences and credentials.
- Smooth Back-To-Top button.
- Reorder page sections (e.g. prioritize Ongoing Dramas) and filter completed titles.

---

### ⚡ Download Host Enhancements

| Host / Service | Enhancement Features |
| :--- | :--- |
| **BuzzHeavier** | Auto-splits folder files by quality (`1080p`, `720p`, `540p`, etc.) into neat tables sorted highest to lowest, with resolution-specific batch copy buttons. |
| **pst.moe / DarkLab / 0g.gg** | Transforms raw text into clickable links, enables same-tab navigation, copy-all-links per resolution, and OLED dark mode. |
| **Transfer.it** | Adds direct download links, one-click PotPlayer stream integration, and batch copy utilities powered by Dynamic Island. |
| **Mega.nz** | Dynamic Island floating pill that pre-fills links into Fetchrr.io. |
| **Fetchrr.io** | Automatically populates Mega links and triggers extraction. |

---

## 🚀 Installation

1. Install a userscript manager extension for your browser:
   - [Violentmonkey](https://violentmonkey.github.io/) *(Recommended)*
   - [Tampermonkey](https://www.tampermonkey.net/)

2. Click the link below to install:

   👉 **[Install Sinflix Modifier](https://raw.githubusercontent.com/mthlpbs/sinflix-modifier/refs/heads/main/sinflix-modifier.user.js)**

3. Your userscript manager will prompt you to confirm the installation.
4. Visit [rentry.co/sin-flix](https://rentry.co/sin-flix) or [rentry.co/sin0flix](https://rentry.co/sin0flix) and the script will activate automatically!

---

## 🌐 Supported Domains

- `https://rentry.co/sin-flix*`
- `https://rentry.co/sin0flix*`
- `https://text.is/Sinflix*`
- `https://buzzheavier.com/*`
- `https://pst.moe/paste/*`
- `https://p.darklab.sh/*`
- `https://0g.gg/*`
- `https://transfer.it/*`
- `https://mega.nz/*`
- `https://fetchrr.io/*`

---

## 📄 License

[MIT](https://opensource.org/licenses/MIT) © 2026 [mthlpbs](https://greasyfork.org/en/users/1490967-mthlpbs)
