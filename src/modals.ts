import { App, Modal, Setting } from 'obsidian';

/** Asks what the passages add up to. Stays open, with the reason, if it cannot be filed. */
export class ClaimModal extends Modal {
	private claim = '';
	private busy = false;

	constructor(
		app: App,
		private count: number,
		private submit: (claim: string) => Promise<void>,
	) {
		super(app);
	}

	onOpen(): void {
		this.setTitle('What do you think?');
		const { contentEl } = this;
		contentEl.createEl('p', {
			text: `Write it as a claim, in your own words. It becomes the note’s title, with ${
				this.count === 1 ? 'the passage' : `the ${this.count} passages`
			} below as evidence.`,
		});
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
