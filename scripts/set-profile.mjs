#!/usr/bin/env node
// Sets the bot photo, descriptions and commands. Reads TELEGRAM_BOT_TOKEN from the env; prints no secrets.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
if (!token) {
  console.error("Set TELEGRAM_BOT_TOKEN first.");
  process.exit(1);
}

const photoPath = resolve(process.argv[2] || "public/saans-bot-icon.png");

const TEXTS = {
  en: {
    description: "Saans sends one simple daily air card for your city, in Hindi, Telugu or English, and answers questions about the air, your day and indoor tips.",
    short: "One clear air decision for your family.",
    commands: [
      { command: "start", description: "Today’s air card" },
      { command: "language", description: "हिंदी, తెలుగు or English" },
      { command: "checkin", description: "How did today go?" },
      { command: "help", description: "What I can do" },
      { command: "stop", description: "Stop messages" },
    ],
  },
  hi: {
    description: "साँस आपके शहर की हवा का एक सादा कार्ड भेजता है, हिंदी, तेलुगु या अंग्रेज़ी में, और हवा, आपके दिन और घर के सुझावों पर आपके सवालों का जवाब देता है।",
    short: "परिवार के लिए हवा का एक साफ फ़ैसला।",
    commands: [
      { command: "start", description: "आज का हवा कार्ड" },
      { command: "language", description: "हिंदी, తెలుగు या English" },
      { command: "checkin", description: "आज का हिसाब" },
      { command: "help", description: "मैं क्या कर सकता हूँ" },
      { command: "stop", description: "संदेश बंद करें" },
    ],
  },
  te: {
    description: "సాన్స్ మీ నగరం గాలి గురించి ఒక సరళమైన కార్డును హిందీ, తెలుగు లేదా ఆంగ్లంలో పంపుతుంది, మరియు గాలి, మీ రోజు, ఇంటి చిట్కాలపై ప్రశ్నలకు సమాధానం ఇస్తుంది.",
    short: "మీ కుటుంబానికి ఒక స్పష్టమైన గాలి నిర్ణయం.",
    commands: [
      { command: "start", description: "నేటి గాలి కార్డు" },
      { command: "language", description: "हिंदी, తెలుగు లేదా English" },
      { command: "checkin", description: "నేటి లెక్క" },
      { command: "help", description: "నేను ఏమి చేయగలను" },
      { command: "stop", description: "సందేశాలు ఆపండి" },
    ],
  },
};

async function call(method, body, isForm = false) {
  const url = `https://api.telegram.org/bot${token}/${method}`;
  const res = isForm
    ? await fetch(url, { method: "POST", body })
    : await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!json.ok) console.error(`${method} failed: ${json.error_code} ${json.description}`);
  else console.log(`${method} ok`);
  return json.ok;
}

const form = new FormData();
form.append("photo", new Blob([readFileSync(photoPath)], { type: "image/png" }), "saans-bot-icon.png");
let ok = await call("setMyProfilePhoto", form, true);

for (const [code, t] of Object.entries(TEXTS)) {
  ok = (await call("setMyDescription", { language_code: code, description: t.description })) && ok;
  ok = (await call("setMyShortDescription", { language_code: code, short_description: t.short })) && ok;
  ok = (await call("setMyCommands", { language_code: code, commands: t.commands })) && ok;
}
// Default (no language_code) follows English.
ok = (await call("setMyDescription", { description: TEXTS.en.description })) && ok;
ok = (await call("setMyShortDescription", { short_description: TEXTS.en.short })) && ok;
ok = (await call("setMyCommands", { commands: TEXTS.en.commands })) && ok;
process.exit(ok ? 0 : 1);
