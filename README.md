# TundraSing

A family videoke that runs on GitHub Pages. No database and no server to maintain.

- `index.html` is the TV screen (laptop with HDMI, or the TV's browser)
- `remote.html` is the phone page (guests open it by scanning the QR code)

## Open it

TV screen: https://ernie1213.github.io/TundraSing/ (press **Start singing**)

This needs GitHub Pages turned on: **Settings > Pages**, branch `main`, folder `/ (root)`, **Save**.

## Turn on song search (free)

Without a key, you can still reserve by pasting YouTube links. For search:

1. Open https://console.cloud.google.com and create a project.
2. Search for **YouTube Data API v3** and press **Enable**.
3. Go to **APIs & Services > Credentials > Create credentials > API key**.
4. Edit the key. Under **Application restrictions** choose **Websites** and add `https://ernie1213.github.io/*`. Under **API restrictions** choose only **YouTube Data API v3**.
5. On the TV screen, open **Settings**, paste the key, and save.

**Never put the key in these files.** The repository is public. The key is stored only in the TV's browser.

### Another computer or TV

In **Settings**, click **Copy setup link**, then open that link once on the other screen. It saves the key and host PIN there. The key is inside the link, so keep it private and never post it.

## Good to know

- The songbook is saved in the browser of the TV screen. Clearing browser data erases it, so use **Settings > Back up songbook** now and then.
- Open the TV page on one screen only.
- The host PIN is in **Settings** on the TV. The host can pause, skip, change the volume and move songs.
- On a laptop, type a song number and press **Enter** to reserve it.
- **Full screen** shows a big video with the next singer in a bar below it.
- **Stop song** on the TV goes to the next singer. Singers can also stop their own song on their phone.
- The score is random, just for fun.
- Some YouTube videos do not allow playing on other sites. The app skips them and tells everyone to pick another version.
- Phones find the TV through the free public PeerJS service, so both need internet.
- For family use. Renting it out or charging per song needs music licensing, and YouTube's terms limit commercial use.

## Included libraries

PeerJS (MIT), qrcode-generator (MIT), Bowlby One and Figtree fonts (SIL Open Font License 1.1).
