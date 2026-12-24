import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

/** Asks without echoing what is typed. */
export class PasswordPrompt {
  static ask(question: string): Promise<string> {
    if (!process.stdin.isTTY) throw new Error('No terminal to ask on: set BERTH_BACKUP_PASSWORD');
    process.stderr.write(question);
    const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
    const reader = createInterface({ input: process.stdin, output: silent, terminal: true });
    return new Promise((resolve) => {
      reader.question('', (answer) => {
        reader.close();
        process.stderr.write('\n');
        resolve(answer);
      });
    });
  }
}
