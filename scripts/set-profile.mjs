#!/usr/bin/env node
// Sets the bot photo, descriptions and commands. Reads TELEGRAM_BOT_TOKEN from the env; prints no secrets.
// Static profile photos must be JPEG, sent as InputProfilePhotoStatic with attach://.
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
if (!token) {
  console.error("Set TELEGRAM_BOT_TOKEN first.");
  process.exit(1);
}

const photoPath = resolve(process.argv[2] || "public/saans-bot-icon.png");
const tmp = mkdtempSync(join(tmpdir(), "saans-bot-"));
const jpgPath = extname(photoPath).toLowerCase() === ".jpg" || extname(photoPath).toLowerCase() === ".jpeg"
  ? photoPath
  : join(tmp, "photo.jpg");
if (jpgPath !== photoPath) {
  execFileSync("python3", ["-c", "from PIL import Image; import sys; im=Image.open(sys.argv[1]).convert('RGB'); im=im.resize((640,640), Image.Resampling.LANCZOS); im.save(sys.argv[2], 'JPEG', quality=92)", photoPath, jpgPath]);
}

const TEXTS = {
  en: {
    description: "Saans sends one simple daily air card for your city, in Hindi, Telugu or English, and answers questions about the air, your day and indoor tips.",
    short: "One clear air decision for your family.",
    commands: [
      { command: "start", description: "Today's air card" },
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

async function callJson(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!json.ok) console.error(`${method} failed: ${json.error_code} ${json.description}`);
  else console.log(`${method} ok`);
  return json.ok;
}

async function setPhoto() {
  const form = new FormData();
  form.append("photo", JSON.stringify({ type: "static", photo: "attach://pic" }));
  form.append("pic", new Blob([readFileSync(jpgPath)], { type: "image/jpeg" }), "saans-bot-icon.jpg");
  const res = await fetch(`https://api.telegram.org/bot${token}/setMyProfilePhoto`, { method: "POST", body: form });
  const json = await res.json();
  if (!json.ok) console.error(`setMyProfilePhoto failed: ${json.error_code} ${json.description}`);
  else console.log("setMyProfilePhoto ok");
  return json.ok;
}

let ok = await setPhoto();
for (const [code, t] of Object.entries(TEXTS)) {
  ok = (await callJson("setMyDescription", { language_code: code, description: t.description })) && ok;
  ok = (await callJson("setMyShortDescription", { language_code: code, short_description: t.short })) && ok;
  ok = (await callJson("setMyCommands", { language_code: code, commands: t.commands })) && ok;
}
ok = (await callJson("setMyDescription", { description: TEXTS.en.description })) && ok;
ok = (await callJson("setMyShortDescription", { short_description: TEXTS.en.short })) && ok;
ok = (await callJson("setMyCommands", { commands: TEXTS.en.commands })) && ok;
try { rmSync(tmp, { recursive: true, force: true }); } catch {}
process.exit(ok ? 0 : 1);
