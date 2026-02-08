const emailInput = document.getElementById("emailAddress");
const copyButton = document.getElementById("copyButton");
const regenButton = document.getElementById("regenButton");
const messageList = document.getElementById("messageList");
const emptyState = document.getElementById("emptyState");
const detailSection = document.getElementById("messageDetail");
const detailSubject = document.getElementById("detailSubject");
const detailSender = document.getElementById("detailSender");
const detailTime = document.getElementById("detailTime");
const detailContent = document.getElementById("detailContent");
const deleteButton = document.getElementById("deleteButton");
const refreshStatus = document.getElementById("refreshStatus");
const expiryInfo = document.getElementById("expiryInfo");
const themeToggle = document.getElementById("themeToggle");
const domainSelect = document.getElementById("domainSelect");
const soundToggle = document.getElementById("soundToggle");

let mailboxId = null;
let currentMessageId = null;
let lastMessageCount = 0;
let refreshTimer = null;

// Tiny silent WAV used as a placeholder for notification.
const notificationSound = new Audio(
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgLsAAAB3AQACABAAZGF0YQAAAAA="
);

// Apply light/dark theme to the document.
function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  themeToggle.textContent = theme === "dark" ? "☀️ Light" : "🌙 Dark";
  localStorage.setItem("theme", theme);
}

function formatTime(timestamp) {
  const date = new Date(timestamp * 1000);
  return date.toLocaleString();
}

async function fetchDomains() {
  const response = await fetch("/api/domains");
  const data = await response.json();
  domainSelect.innerHTML = "";
  data.domains.forEach((domain) => {
    const option = document.createElement("option");
    option.value = domain;
    option.textContent = domain;
    domainSelect.appendChild(option);
  });
}

// Create a mailbox and refresh the inbox.
async function createMailbox() {
  refreshStatus.textContent = "Creating mailbox...";
  const response = await fetch("/api/mailboxes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ domain: domainSelect.value })
  });

  if (!response.ok) {
    refreshStatus.textContent = "Failed to create mailbox";
    return;
  }

  const data = await response.json();
  mailboxId = data.mailboxId;
  emailInput.value = data.address;
  expiryInfo.textContent = `Expires at ${formatTime(data.expiresAt)}.`;
  lastMessageCount = 0;
  await refreshMessages();
}

// Poll for new messages every 5 seconds.
async function refreshMessages() {
  if (!mailboxId) return;
  refreshStatus.textContent = "Refreshing...";
  const response = await fetch(`/api/mailboxes/${mailboxId}/messages`);

  if (!response.ok) {
    refreshStatus.textContent = "Mailbox expired. Regenerate a new one.";
    return;
  }

  const data = await response.json();
  const { messages } = data;
  messageList.innerHTML = "";
  emptyState.style.display = messages.length === 0 ? "block" : "none";

  messages.forEach((message) => {
    const item = document.createElement("li");
    item.className = "message-item";
    item.innerHTML = `
      <div class="message-meta">
        <strong>${message.subject}</strong>
        <span>${message.sender}</span>
      </div>
      <span class="message-time">${formatTime(message.received_at)}</span>
    `;
    item.addEventListener("click", () => openMessage(message.id));
    messageList.appendChild(item);
  });

  if (soundToggle.checked && messages.length > lastMessageCount) {
    notificationSound.play().catch(() => undefined);
  }

  lastMessageCount = messages.length;
  refreshStatus.textContent = "Refreshing every 5s";
}

// Open a message in the detail panel.
async function openMessage(messageId) {
  const response = await fetch(`/api/messages/${messageId}`);
  if (!response.ok) return;
  const data = await response.json();
  const { message } = data;
  currentMessageId = message.id;
  detailSubject.textContent = message.subject;
  detailSender.textContent = `From: ${message.sender}`;
  detailTime.textContent = formatTime(message.received_at);
  detailContent.innerHTML = message.content;
  detailSection.classList.remove("hidden");
}

// Delete the currently opened message.
async function deleteMessage() {
  if (!currentMessageId) return;
  const response = await fetch(`/api/messages/${currentMessageId}`, {
    method: "DELETE"
  });
  if (!response.ok) return;
  currentMessageId = null;
  detailSection.classList.add("hidden");
  await refreshMessages();
}

copyButton.addEventListener("click", async () => {
  if (!emailInput.value) return;
  await navigator.clipboard.writeText(emailInput.value);
  copyButton.textContent = "Copied!";
  setTimeout(() => (copyButton.textContent = "Copy"), 1500);
});

regenButton.addEventListener("click", async () => {
  await createMailbox();
});

themeToggle.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  setTheme(current === "dark" ? "light" : "dark");
});

deleteButton.addEventListener("click", deleteMessage);

window.addEventListener("load", async () => {
  const savedTheme = localStorage.getItem("theme") || "light";
  setTheme(savedTheme);
  soundToggle.checked = localStorage.getItem("sound") === "true";
  soundToggle.addEventListener("change", () => {
    localStorage.setItem("sound", soundToggle.checked);
  });

  await fetchDomains();
  await createMailbox();
  refreshTimer = setInterval(refreshMessages, 5000);
});
