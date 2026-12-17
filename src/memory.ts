import type { ChatMessage } from './providers/types.js';

/** Память диалога одного сервера: скользящее окно из последних N сообщений. */
export class ConversationMemory {
  private messages: ChatMessage[] = [];

  constructor(private readonly maxMessages: number) {}

  add(role: ChatMessage['role'], content: string): void {
    this.messages.push({ role, content });
    if (this.messages.length > this.maxMessages) {
      this.messages.splice(0, this.messages.length - this.maxMessages);
    }
    // История для LLM должна начинаться с реплики пользователя
    while (this.messages.length && this.messages[0]!.role !== 'user') this.messages.shift();
  }

  snapshot(): ChatMessage[] {
    return this.messages.map((m) => ({ ...m }));
  }

  clear(): void {
    this.messages = [];
  }

  get size(): number {
    return this.messages.length;
  }
}
