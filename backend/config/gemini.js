import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const ai = process.env.CHATBOT_API_KEY ? new GoogleGenAI({
    apiKey: process.env.CHATBOT_API_KEY 
}) : null;

export { ai };
