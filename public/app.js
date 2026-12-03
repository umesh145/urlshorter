const form = document.querySelector("#shorten-form");
const input = document.querySelector("#url-input");
const submitButton = document.querySelector("#submit-button");
const message = document.querySelector("#form-message");
const result = document.querySelector("#result");
const shortUrl = document.querySelector("#short-url");
const destinationNote = document.querySelector("#destination-note");
const copyButton = document.querySelector("#copy-button");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";
  result.hidden = true;
  submitButton.disabled = true;
  submitButton.querySelector("span").textContent = "Making it short…";

  try {
    const response = await fetch("/api/shorten", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: input.value }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Something went wrong. Please try again.");
    }

    shortUrl.href = data.shortUrl;
    shortUrl.textContent = data.shortUrl;
    destinationNote.textContent = `Redirects to ${data.destination}`;
    copyButton.dataset.url = data.shortUrl;
    copyButton.querySelector("span").textContent = "Copy";
    result.hidden = false;
  } catch (error) {
    message.textContent = error.message || "Could not reach Snip. Check your connection and try again.";
  } finally {
    submitButton.disabled = false;
    submitButton.querySelector("span").textContent = "Make it short";
  }
});

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(copyButton.dataset.url);
    copyButton.querySelector("span").textContent = "Copied!";
  } catch {
    message.textContent = "Clipboard access is unavailable. Select the link to copy it.";
  }
});
