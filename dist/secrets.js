"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadSecrets = loadSecrets;
const AWS = __importStar(require("aws-sdk"));
async function loadSecrets() {
    if (!process.env.JWT_SECRET && process.env.JWT_SECRET_ARN) {
        const region = process.env.JWT_SECRET_ARN.split(':')[3] || process.env.AWS_REGION;
        const sm = new AWS.SecretsManager({ region });
        const out = await sm
            .getSecretValue({ SecretId: process.env.JWT_SECRET_ARN })
            .promise();
        if (out.SecretString)
            process.env.JWT_SECRET = out.SecretString.trim();
    }
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
        throw new Error('JWT_SECRET (or JWT_SECRET_ARN) must be set to a secret of 32+ characters');
}
//# sourceMappingURL=secrets.js.map