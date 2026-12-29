# Gmail Office Assistant

Build plan and rules: `../Requirements/gmail-assistant-skills/BUILD_GUIDE.md`.

```
npm ci              install the pinned packages
npm run dev         open the app
npm run check       type check, lint, unit tests, window test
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
