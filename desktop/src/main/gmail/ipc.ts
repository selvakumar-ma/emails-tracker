import { dialog } from 'electron';
import type { ActionResult } from '../../../../shared/api';
import type { AccountService } from './account';

export async function confirmAccount(email: string, replaces: boolean): Promise<boolean> {
  const { response } = await dialog.showMessageBox({
    type: 'question',
    message: `Connect ${email}?`,
    detail: replaces
      ? 'Mail data from the previously connected account will be removed.'
      : 'The assistant gets read-only access to this mailbox.',
    buttons: ['Cancel', 'Connect'],
    defaultId: 0,
    cancelId: 0,
  });
  return response === 1;
}

export async function confirmDisconnect(service: AccountService): Promise<ActionResult> {
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    message: 'Disconnect Gmail?',
    detail: 'Deleting removes the stored mail data and classifications. Your rules and corrections are kept.',
    buttons: ['Cancel', 'Disconnect, keep data', 'Disconnect and delete data'],
    defaultId: 0,
    cancelId: 0,
  });
  return response === 0 ? 'cancelled' : service.disconnect(response === 2);
}
