import { app, dialog, Menu, nativeImage, Notification, Tray } from 'electron';
import type { Notice } from './alerts/service';

/** A small square with a light "M" stripe, drawn here so that no image file is needed. */
function icon(): Electron.NativeImage {
  const size = 32;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const flap = y > 7 && y < 24 && Math.abs(y - (20 - Math.abs(x - 15.5))) < 1.6;
      const at = (y * size + x) * 4;
      pixels.set(flap ? [255, 255, 255, 255] : [160, 90, 20, 255], at); // BGRA
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: size, height: size });
}

export function createTray(open: () => void): Tray {
  const tray = new Tray(icon());
  tray.setToolTip('Gmail Office Assistant');
  const quit = async (): Promise<void> => {
    const { response } = await dialog.showMessageBox({
      type: 'question',
      message: 'Quit the assistant?',
      detail: 'Desktop alerts and mail checks are paused until you start it again.',
      buttons: ['Cancel', 'Quit'],
      defaultId: 0,
      cancelId: 0,
    });
    if (response === 1) app.quit();
  };
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open', click: open },
      { label: 'Quit (pauses alerts)', click: () => void quit() },
    ]),
  );
  tray.on('click', open);
  return tray;
}

// Kept so that a notification is not garbage-collected before it is clicked.
const live = new Set<Notification>();

export function showNotice(notice: Notice, open: (itemId?: string) => void): Promise<boolean> {
  if (!Notification.isSupported()) return Promise.resolve(false);
  return new Promise((resolve) => {
    const notification = new Notification({ title: notice.title, body: notice.body });
    live.add(notification);
    const timer = setTimeout(() => {
      resolve(true);
    }, 3000);
    notification.once('show', () => {
      clearTimeout(timer);
      resolve(true);
    });
    notification.once('failed', () => {
      clearTimeout(timer);
      resolve(false);
    });
    notification.once('click', () => {
      open(notice.itemId);
    });
    notification.once('close', () => live.delete(notification));
    notification.show();
  });
}

/** Only the installed app can register itself; a development run would register the bare Electron program. */
export function setStartAtLogin(enabled: boolean): void {
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: enabled, args: ['--hidden'] });
}
