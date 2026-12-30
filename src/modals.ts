import { App, Modal, Setting } from 'obsidian';
import { gapText } from './compose';
import type { Item } from './tray';

/** Asks what the passages add up to. Stays open, with the reason, if it cannot be filed. */
export class ClaimModal extends Modal {
	private claim = '';
	private busy = false;

	constructor(
		app: App,
		private items: readonly Item[],
		private submit: (claim: string) => Promise<void>,
		/** The question it answers, if there is one. */
		private question: string | null = null,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		const gaps = this.items.flatMap(({ gap }) => (gap ? [gap] : []));
		const passages = this.items.length - gaps.length;
		const [first] = gaps;
		this.setTitle(
			first && gaps.length === 1
				? `What connects ${first.between[0].label} and ${first.between[1].label}?`
				: (this.question ?? 'What do you think?'),
		);
		const evidence =
			passages === 0
				? ''
				: `, with ${passages === 1 ? 'the passage' : `the ${passages} passages`} you collected as evidence`;
		contentEl.createEl('p', {
			text: `Write it as a claim, in your own words. It becomes the note’s title${evidence}.`,
		});
		for (const gap of gaps) {
			contentEl.createEl('p', { cls: 'trails-gap-text', text: gapText(gap, (n) => n.label) });
		}
		const input = contentEl.createEl('textarea', {
			cls: 'trails-claim',
			attr: { rows: '3', 'aria-label': 'Your claim' },
		});
		const error = contentEl.createDiv({ cls: 'trails-error', attr: { role: 'alert' } });
		const file = async () => {
			if (this.busy) return;
			this.busy = true;
			error.empty();
			try {
				await this.submit(this.claim);
				this.close();
			} catch (reason) {
				error.setText(reason instanceof Error ? reason.message : String(reason));
			} finally {
				this.busy = false;
			}
		};
		input.addEventListener('input', () => (this.claim = input.value.replace(/\s+/g, ' ')));
		input.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter' || event.isComposing) return;
			event.preventDefault();
			void file();
		});
		new Setting(contentEl)
			.addButton((button) => button.setButtonText('Create note').setCta().onClick(() => void file()))
			.addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()));
		input.focus();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export class ConfirmModal extends Modal {
	constructor(
		app: App,
		private question: string,
		private action: string,
		private confirmed: () => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.setTitle(this.question);
		new Setting(this.contentEl)
			.addButton((button) =>
				button
					.setButtonText(this.action)
					.setWarning()
					.onClick(() => {
						this.close();
						this.confirmed();
					}),
			)
			.addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()));
	}
}
