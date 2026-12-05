import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import { toNodeHandler } from "better-auth/node";

import { createAuth } from "./auth.js";
import { createVerifyToken } from "./verifyToken.js";

import { addEquipmentRoutes } from "./equipmentRoutes.js";
import { addOwnerEquipmentRoutes } from "./ownerEquipmentRoutes.js";
import { addAdminEquipmentRoutes } from "./adminEquipmentRoutes.js";
import { addAdminEquipmentManageRoutes } from "./adminEquipmentManageRoutes.js";
import { addPublicEquipmentRoutes } from "./publicEquipmentRoutes.js";
import { addFavoriteRoutes } from "./favoriteRoutes.js";
import { addRentalQuoteRoutes } from "./rentalQuoteRoutes.js";
import { addStripeRoutes } from "./stripeRoutes.js";
import { addBookingRoutes } from "./bookingRoutes.js";
import { addAdminRentalRoutes } from "./adminRentalRoutes.js";
import { addAdminUserRoutes } from "./adminUserRoutes.js";
import { addAnalyticsRoutes } from "./analyticsRoutes.js";
import { addAdminAnalyticsRoutes } from "./adminAnalyticsRoutes.js";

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
    if (!process.env.MONGODB_URI) {
        throw new Error("MONGODB_URI is missing.");
    }

    if (
        !process.env.BETTER_AUTH_URL ||
        !process.env.BETTER_AUTH_SECRET
    ) {
        throw new Error("Better Auth settings are missing.");
    }

    if (!process.env.CLIENT_URL) {
        throw new Error("CLIENT_URL is missing.");
    }

    const client = new MongoClient(process.env.MONGODB_URI);

    await client.connect();

    const db = client.db("equipbridgeDB");

    console.log(`MongoDB connected: ${db.databaseName}`);

    const auth = createAuth(db, client);
    const verifyToken = createVerifyToken(db);

    app.all("/api/auth/*splat", toNodeHandler(auth));

    // Keep Stripe before JSON parsing so webhook signatures can be verified.
    await addStripeRoutes(app, db, client, verifyToken);

    app.use(express.json());

    await addEquipmentRoutes(app, db, verifyToken);
    await addOwnerEquipmentRoutes(app, db, verifyToken);
    await addAdminEquipmentRoutes(app, db, verifyToken);
    await addAdminEquipmentManageRoutes(app, db, verifyToken);
    await addPublicEquipmentRoutes(app, db, verifyToken);
    await addFavoriteRoutes(app, db, verifyToken);
    await addRentalQuoteRoutes(app, db, verifyToken);
    await addBookingRoutes(app, db, verifyToken);
    await addAdminRentalRoutes(app, db, verifyToken);
    await addAdminUserRoutes(app, db, client, verifyToken);
    await addAnalyticsRoutes(app, db, verifyToken);
    await addAdminAnalyticsRoutes(app, db, verifyToken);

    app.get("/", (_req, res) => {
        res.send("EquipBridge server is running");
    });

    app.get("/api/me", verifyToken, (req, res) => {
        res.set("Cache-Control", "no-store");

        res.send({
            message: "JWT verified successfully.",
            user: req.user,
        });
    });
};

// Finish initialization before Vercel receives the app.
try {
    await startServer();
} catch (error) {
    console.error("Server startup failed:", error.message);
    throw error;
}

// Start a local server when running outside Vercel.
if (!process.env.VERCEL) {
    app.listen(port, () => {
        console.log(
            `Server is running on http://localhost:${port}`
        );
    });
}

export default app;