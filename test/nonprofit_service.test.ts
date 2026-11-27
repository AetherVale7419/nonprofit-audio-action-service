import assert from "node:assert/strict";
import { chooseAction } from "../src/nonprofit_service.ts";

assert.equal(chooseAction("Please send a donation receipt to Mei"), "receipt");
assert.equal(chooseAction("Remind the volunteer about Saturday's shift"), "volunteer_reminder");
assert.equal(chooseAction("Summarize the spring campaign response"), "campaign_report");
console.log("domain decision test passed");
