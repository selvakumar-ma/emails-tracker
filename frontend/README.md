# Gmail Office Assistant: interface

The screens of the app, used by the desktop app (`../desktop`) and the hosted web demo. Shared types are in `../shared`.

```
npm ci              install the pinned packages
npm run build       build into dist/
npm run check       type check, lint, unit tests, build
```

To work on the screens, run `npm run dev` in `../desktop`. It starts this dev server and the desktop app together;
`npm run build` with `VITE_API_URL` set makes the web demo, which talks to `../backend`; see `../DEPLOYMENT.md`.
