// Modal component

import { esc } from "../format.js";

export function modalForm(title: string, fields: string, submitLabel = "Save", submitClass = "btn"): string {
  return `
    <h3 class="modal-title">${esc(title)}</h3>
    <form class="stack" id="modal-form">
      ${fields}
      <div class="actions">
        <button class="${submitClass}" type="submit" id="modal-submit-btn">${esc(submitLabel)}</button>
        <button class="btn secondary" type="button" data-close-modal onclick="window.closeModal()">Cancel</button>
      </div>
    </form>
  `;
}

export function doubleVerifyModalForm(
  title: string,
  messageHtml: string,
  requiredWord: string = "DELETE",
  actionLabel: string = "Delete Permanently"
): string {
  return `
    <h3 class="modal-title" style="color: var(--danger, #dc2626);">${esc(title)}</h3>
    <form class="stack" id="modal-form">
      <div>${messageHtml}</div>
      <div style="background: rgba(220, 38, 38, 0.08); border-left: 3px solid var(--danger, #dc2626); padding: 12px; border-radius: 6px; margin: 8px 0;">
        <p style="margin: 0 0 10px 0; font-size: 13px; font-weight: 600; color: var(--ink);">Double verification required</p>
        <label style="display: flex; align-items: flex-start; gap: 8px; font-size: 13px; cursor: pointer; margin-bottom: 10px;">
          <input type="checkbox" id="modal-verify-check" style="margin-top: 2px;">
          <span>I understand that this action is permanent and cannot be undone.</span>
        </label>
        <label style="font-size: 13px; display: block;">
          Type <strong style="color: var(--danger, #dc2626);">${esc(requiredWord)}</strong> below to confirm:
          <input type="text" id="modal-verify-text" class="upper" placeholder="Type ${esc(requiredWord)}" autocomplete="off" style="margin-top: 6px; width: 100%;">
        </label>
      </div>
      <div class="actions">
        <button class="btn danger" type="submit" id="modal-submit-btn" disabled>${esc(actionLabel)}</button>
        <button class="btn secondary" type="button" data-close-modal onclick="window.closeModal()">Cancel</button>
      </div>
    </form>
  `;
}

export function setupDoubleVerification(
  requiredWord: string,
  onConfirm: () => Promise<void>
): void {
  const form = document.getElementById("modal-form") as HTMLFormElement | null;
  const submitBtn = document.getElementById("modal-submit-btn") as HTMLButtonElement | null;
  const check = document.getElementById("modal-verify-check") as HTMLInputElement | null;
  const input = document.getElementById("modal-verify-text") as HTMLInputElement | null;

  if (!form || !submitBtn || !check || !input) return;

  const validate = () => {
    const isChecked = check.checked;
    const isWordMatch = input.value.trim().toUpperCase() === requiredWord.toUpperCase();
    submitBtn.disabled = !(isChecked && isWordMatch);
  };

  check.addEventListener("change", validate);
  input.addEventListener("input", validate);
  input.addEventListener("keyup", validate);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (check.checked && input.value.trim().toUpperCase() === requiredWord.toUpperCase()) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Processing...";
      await onConfirm();
    }
  });
}
