# Gmail Office Assistant: demo web backend

Serves the web interface with invented sample mail. It never connects to Gmail or a model.

```
npm ci --ignore-scripts     the database package ships ready-built files, so nothing is compiled
npm run check               type check, lint, tests, build
npm start                   run the built server (needs the variables below)
```

| Variable | Value |
|---|---|
| `DEMO_PASSWORD` | At least 12 characters. Give it only to the people who should see the demo |
| `ALLOWED_ORIGIN` | The interface address, such as `https://name.vercel.app`, with no trailing slash |
| `PORT` | Set by the host; 8787 otherwise |

Everyone who signs in shares one sample mailbox. It is rebuilt when the server restarts or someone chooses **Reset demo**.
