# 牛肉丸AI画布 HyperFrames Promo

This is a standalone HyperFrames product promo concept for the current infinite canvas app. It does not modify the React/Vite product code.

## Files

- `DESIGN.md` - visual identity and constraints
- `STORYBOARD.md` - 42 second storyboard and narration beats
- `index.html` - HyperFrames composition source
- `assets/logo.svg` - copied from `public/favicon.svg`
- `scripts/create-audio.mjs` - generates narration and ambient bed audio

## Commands

```powershell
node .\scripts\create-audio.mjs
npx.cmd --yes hyperframes@0.6.43 lint .
npx.cmd --yes hyperframes@0.6.43 inspect . --samples 12
npx.cmd --yes hyperframes@0.6.43 preview --port 3017
npx.cmd --yes hyperframes@0.6.43 render . --output .\renders\niurouwan-ai-canvas-promo.mp4 --quality standard --fps 30
```
