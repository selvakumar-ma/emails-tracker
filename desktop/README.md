# Gmail Office Assistant: desktop app and backend

Build plan and rules: `../Requirements/gmail-assistant-skills/BUILD_GUIDE.md`.

```
npm ci              install the pinned packages
npm run dev         open the app (run npm ci in ../frontend first)
npm run check       type check, lint, unit tests, window test
npm run package     build the installer, including the interface from ../frontend
```

## Google setup (once)

Sign in to the Google Cloud console with the Gmail account you want to monitor.

1. Open https://console.cloud.google.com/auth/overview/personal and create a **Personal** project.
   This choice is permanent for that project, and only the account that creates it can sign in.
2. In APIs & Services > Library, enable the **Gmail API**.
3. Open https://console.cloud.google.com/auth/clients, choose **Create client**, type **Desktop app**.
   (The Personal onboarding page may have created this client already.)
4. Copy `.env.example` to `.env` in this folder and paste in the client ID and secret.
5. Run `npm run dev` and choose **Connect Gmail**.

Do not share the `.env` file or paste its contents into a chat.

## Local model (once)

Ranking needs [Ollama](https://ollama.com) running on this PC and at least one small model:

```
ollama pull <model name>
```

Pick the model under **Ranking** in the app; until you do, `granite4.2:3b` is used if it is installed.
A message that fails is set aside for 5 minutes, then 30 minutes, then 2 hours, so that other mail is still ranked. Email text is sent only to Ollama on `127.0.0.1`. Leave Ollama's
network access turned off; it has no password.

To measure accuracy, open **Check the model's accuracy**, label about 100 messages, then switch models. Each model
ranks the labelled mail again and the results are shown side by side.

## Alerts and the tray

Closing the window leaves the assistant running in the system tray, so checks and alerts continue. Quit from the tray
icon to stop it. Alerts are only for Critical and High mail that arrives after alerts first start, and they wait out
quiet hours. Starting with Windows works only in the installed app.

## Install

`npm run package` builds the installer in `release/`. It is not signed, so Windows SmartScreen warns: choose
**More info**, then **Run anyway**. The installed app reads the Google client details from
`%APPDATA%\gmail-office-assistant\oauth.env` (same format as `.env`) and shares its data with the development
version, so run only one at a time.

## Backup

**Settings > Your data** saves or restores sender rules and settings. Mail is not included; it syncs again from Gmail.
