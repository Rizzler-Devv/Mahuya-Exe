/**
 * @author NTKhang (original), maintained by xalman
 * ! The source code is written by NTKhang, please don't change the author's name everywhere. Thank you for using
 * ! Official source code: https://github.com/maybe-nx-back/GOAT-BOT-UPDATED
 * ! If you do not download the source code from the above address, you are using an unknown version and at risk of having your account hacked
 */

const { compact: compactLog } = require('./logger/log.js');

// Parent-process liveness signal. The Render/web supervisor uses this to
// detect a blocked child event loop (a child that never exits on its own).
const BOT_HEARTBEAT_INTERVAL = Math.max(10000, Number(process.env.BOT_HEARTBEAT_INTERVAL_MS) || 20000);
const botHeartbeatTimer = setInterval(() => {
	if (typeof process.send !== 'function' || !process.connected) return;
	let fcaStatus = null;
	try {
		const api = global.GoatBot && global.GoatBot.fcaApi;
		if (api && typeof api.getMcpStatus === 'function') fcaStatus = api.getMcpStatus();
	} catch (_) {}
	try {
		process.send({ type: 'bot-heartbeat', at: Date.now(), uptime: process.uptime(), fca: fcaStatus });
	} catch (_) {}
}, BOT_HEARTBEAT_INTERVAL);
botHeartbeatTimer.unref();
process.on('unhandledRejection', error => {
	console.error('[unhandledRejection]', compactLog(error));
});
// An uncaught exception can leave the event loop alive while the bot's internal
// state is corrupted. Exit non-zero so the parent process manager can recover.
process.on('uncaughtException', error => {
	console.error('[uncaughtException:fatal]', compactLog(error));
	process.exitCode = 1;
	setImmediate(() => process.exit(1));
});

const axios = require("axios");
const fs = require("fs-extra");
const google = require("googleapis").google;
const nodemailer = require("nodemailer");
const { execSync } = require('child_process');
const log = require('./logger/log.js');
const path = require("path");

process.env.BLUEBIRD_W_FORGOTTEN_RETURN = 0; 

function validJSON(pathDir) {
	try {
		if (!fs.existsSync(pathDir))
			throw new Error(`File "${pathDir}" not found`);
		execSync(`npx jsonlint "${pathDir}"`, { stdio: 'pipe' });
		return true;
	}
	catch (err) {
		let msgError = err.message;
		msgError = msgError.split("\n").slice(1).join("\n");
		const indexPos = msgError.indexOf("    at");
		msgError = msgError.slice(0, indexPos != -1 ? indexPos - 1 : msgError.length);
		throw new Error(msgError);
	}
}

// Fixed to always use standard file names regardless of NODE_ENV
const dirConfig = path.normalize(`${__dirname}/config.json`);
const dirConfigCommands = path.normalize(`${__dirname}/configCommands.json`);
const dirAccount = path.resolve(process.env.BOT_DATA_DIR || __dirname, "account.txt");

for (const pathDir of [dirConfig, dirConfigCommands]) {
	try {
		validJSON(pathDir);
	}
	catch (err) {
		log.error("CONFIG", `Invalid JSON file "${pathDir.replace(__dirname, "")}":\n${err.message.split("\n").map(line => `  ${line}`).join("\n")}\nPlease fix it and restart bot`);
		process.exit(0);
	}
}

const config = require(dirConfig);
// Private deployment settings are supplied through Render environment variables.
config.database = config.database || {};
config.database.uriMongodb = process.env.MONGODB_URI || config.database.uriMongodb || "";
config.credentials = config.credentials || {};
config.credentials.gmailAccount = config.credentials.gmailAccount || {};
for (const [key, envName] of Object.entries({ email: "GMAIL_ACCOUNT", clientId: "GMAIL_CLIENT_ID", clientSecret: "GMAIL_CLIENT_SECRET", refreshToken: "GMAIL_REFRESH_TOKEN", apiKey: "GMAIL_API_KEY" })) {
  if (process.env[envName]) config.credentials.gmailAccount[key] = process.env[envName];
}
config.credentials.gRecaptcha = config.credentials.gRecaptcha || {};
if (process.env.RECAPTCHA_SITE_KEY) config.credentials.gRecaptcha.siteKey = process.env.RECAPTCHA_SITE_KEY;
if (process.env.RECAPTCHA_SECRET_KEY) config.credentials.gRecaptcha.secretKey = process.env.RECAPTCHA_SECRET_KEY;
config.dashBoard = config.dashBoard || {};
if (process.env.DASHBOARD_PASSWORD) config.dashBoard.adminKey = process.env.DASHBOARD_PASSWORD;
config.serverUptime = config.serverUptime || {};
config.serverUptime.socket = config.serverUptime.socket || {};
if (process.env.UPTIME_VERIFY_TOKEN) config.serverUptime.socket.verifyToken = process.env.UPTIME_VERIFY_TOKEN;
if (config.whiteListMode?.whiteListIds && Array.isArray(config.whiteListMode.whiteListIds))
	config.whiteListMode.whiteListIds = config.whiteListMode.whiteListIds.map(id => id.toString());
const configCommands = require(dirConfigCommands);

global.GoatBot = {
	startTime: Date.now() - process.uptime() * 1000, 
	commands: new Map(), 
	eventCommands: new Map(), 
	commandFilesPath: [], 
	eventCommandsFilesPath: [], 
	aliases: new Map(), 
	onFirstChat: [], 
	onChat: [], 
	onEvent: [], 
	onReply: new Map(), 
	onReaction: new Map(), 
	onAnyEvent: [], 
	config, 
	configCommands, 
	envCommands: {}, 
	envEvents: {}, 
	envGlobal: {}, 
	reLoginBot: function () { }, 
	Listening: null, 
	oldListening: [], 
	callbackListenTime: {}, 
	storage5Message: [], 
	fcaApi: null, 
	botID: null 
};

global.db = {
	allThreadData: [],
	allUserData: [],
	allDashBoardData: [],
	allGlobalData: [],
	threadModel: null,
	userModel: null,
	dashboardModel: null,
	globalModel: null,
	threadsData: null,
	usersData: null,
	dashBoardData: null,
	globalData: null,
	receivedTheFirstMessage: {}
};

global.client = {
	dirConfig,
	dirConfigCommands,
	dirAccount,
	countDown: {},
	cache: {},
	database: {
		creatingThreadData: [],
		creatingUserData: [],
		creatingDashBoardData: [],
		creatingGlobalData: []
	},
	commandBanned: configCommands.commandBanned
};

const utils = require("./utils.js");
global.utils = utils;
const { colors } = utils;

global.temp = {
	createThreadData: [],
	createUserData: [],
	createThreadDataError: [], 
	filesOfGoogleDrive: {
		arraybuffer: {},
		stream: {},
		fileNames: {}
	},
	contentScripts: {
		cmds: {},
		events: {}
	}
};

const watchAndReloadConfig = (dir, type, prop, logName) => {
	let lastModified = fs.statSync(dir).mtimeMs;
	let isFirstModified = true;

	fs.watch(dir, (eventType) => {
		if (eventType === type) {
			const oldConfig = global.GoatBot[prop];
			setTimeout(() => {
				try {
					if (isFirstModified) {
						isFirstModified = false;
						return;
					}
					if (lastModified === fs.statSync(dir).mtimeMs) {
						return;
					}
					global.GoatBot[prop] = JSON.parse(fs.readFileSync(dir, 'utf-8'));
					log.success(logName, `Reloaded ${dir.replace(process.cwd(), "")}`);
				}
				catch (err) {
					log.warn(logName, `Can't reload ${dir.replace(process.cwd(), "")}`);
					global.GoatBot[prop] = oldConfig;
				}
				finally {
					lastModified = fs.statSync(dir).mtimeMs;
				}
			}, 200);
		}
	});
};

watchAndReloadConfig(dirConfigCommands, 'change', 'configCommands', 'CONFIG COMMANDS');
watchAndReloadConfig(dirConfig, 'change', 'config', 'CONFIG');

global.GoatBot.envGlobal = global.GoatBot.configCommands.envGlobal;
global.GoatBot.envCommands = global.GoatBot.configCommands.envCommands;
global.GoatBot.envEvents = global.GoatBot.configCommands.envEvents;

const getText = global.utils.getText;

if (config.autoRestart) {
	const time = config.autoRestart.time;
	if (!isNaN(time) && time > 0) {
		utils.log.info("AUTO RESTART", getText("Goat", "autoRestart1", utils.convertTime(time, true)));
		setTimeout(() => {
			utils.log.info("AUTO RESTART", "Restarting...");
			process.exit(2);
		}, time);
	}
	else if (typeof time == "string" && time.match(/^((((\d+,)+\d+|(\d+(\/|-|#)\d+)|\d+L?|\*(\/\d+)?|L(-\d+)?|\?|[A-Z]{3}(-[A-Z]{3})?) ?){5,7})$/gmi)) {
		utils.log.info("AUTO RESTART", getText("Goat", "autoRestart2", time));
		const cron = require("node-cron");
		cron.schedule(time, () => {
			utils.log.info("AUTO RESTART", "Restarting...");
			process.exit(2);
		});
	}
}

(async () => {
	const gmailAccount = (config.credentials && config.credentials.gmailAccount) || {};
	const { email, clientId, clientSecret, refreshToken } = gmailAccount;
	const gmailConfigured = Boolean(email && clientId && clientSecret && refreshToken);
	let transporter = null;
	if (gmailConfigured) {
		const OAuth2 = google.auth.OAuth2;
		const OAuth2_client = new OAuth2(clientId, clientSecret);
		OAuth2_client.setCredentials({ refresh_token: refreshToken });
		try {
			const accessToken = await OAuth2_client.getAccessToken();
			transporter = nodemailer.createTransport({
				host: "smtp.gmail.com", service: "Gmail",
				auth: { type: "OAuth2", user: email, clientId, clientSecret, refreshToken, accessToken }
			});
		} catch (mailError) {
			utils.log.warn("GMAIL", `Gmail notifications disabled: ${mailError.message}`);
		}
	} else {
		utils.log.warn("GMAIL", "Gmail notifications are disabled until OAuth credentials are configured in Render environment variables.");
	}

	global.utils.sendMail = async function sendMail(options) {
		if (!transporter) throw new Error("Gmail is not configured. Set GMAIL_ACCOUNT, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN.");
		return transporter.sendMail({ from: email, ...options });
	};
	global.utils.transporter = transporter;

	try {
		const rawData = (await axios.get("https://raw.githubusercontent.com/maybe-nx-back/GOAT-BOT-UPDATED/main/package.json")).data;
		const { version } = typeof rawData === "string" ? JSON.parse(rawData) : rawData;
		const currentVersion = require("./package.json").version;
		if (compareVersion(version, currentVersion) === 1)
			utils.log.master("NEW VERSION", getText(
				"Goat",
				"newVersionDetected",
				colors.gray(currentVersion),
			colors.hex("#eb6a07", version),
			colors.hex("#eb6a07", "node update")
		));
	} catch (e) {
		utils.log.err("Goat", "Failed to check for new version", e);
	}

	if (clientId && clientSecret && refreshToken) {
		try {
			const parentIdGoogleDrive = await utils.drive.checkAndCreateParentFolder("GoatBot");
			utils.drive.parentID = parentIdGoogleDrive;
		} catch (driveError) {
			utils.log.warn("GOOGLE DRIVE", `Drive integration unavailable: ${driveError.message}`);
		}
	} else {
		utils.log.warn("GOOGLE DRIVE", "Google Drive features are disabled until OAuth credentials are configured.");
	}

	// Always require the standard login.js
	require(`./bot/login/login.js`);
})();

function compareVersion(version1, version2) {
	const v1 = version1.split(".");
	const v2 = version2.split(".");
	for (let i = 0; i < 3; i++) {
		if (parseInt(v1[i]) > parseInt(v2[i]))
			return 1; 
		if (parseInt(v1[i]) < parseInt(v2[i]))
			return -1; 
	}
	return 0; 
	}
			
