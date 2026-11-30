import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { MongoClient } from "mongodb";

dotenv.config();

const app = express();
const port = process.env.PORT || 7000;

app.use(
    cors({
        origin: process.env.CLIENT_URL,
        credentials: true,
    })
);

const startServer = async () => {
    try {
        if (!process.env.MONGODB_URI) {
            throw new Error("MONGODB_URI is missing from .env");
        }

        const client = new MongoClient(process.env.MONGODB_URI);

        await client.connect();

        const db = client.db("equipbridgeDB");

        console.log(`MongoDB connected: ${db.databaseName}`);

        app.get("/", (_req, res) => {
            res.send("EquipBridge server is running");
        });

        app.listen(port, () => {
            console.log(`Server is running on http://localhost:${port}`);
        });
    } catch (error) {
        console.error("Server startup failed:", error.message);
        process.exit(1);
    }
};

startServer();