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
import { verifyRenter, verifyOwner, verifyAdmin } from "./verifyRoles.js";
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
    try {
        if (!process.env.MONGODB_URI) {
            throw new Error("MONGODB_URI is missing from .env");
        }

        if (!process.env.BETTER_AUTH_URL || !process.env.BETTER_AUTH_SECRET) {
            throw new Error("Better Auth settings are missing from .env");
        }

        const client = new MongoClient(process.env.MONGODB_URI);

        await client.connect();

        const db = client.db("equipbridgeDB");

        console.log(`MongoDB connected: ${db.databaseName}`);

        const auth = createAuth(db, client);
        const verifyToken = createVerifyToken(db);

        app.all("/api/auth/*splat", toNodeHandler(auth));

        await addStripeRoutes(app, db, client, verifyToken);

        app.use(express.json());

        addEquipmentRoutes(app, db, verifyToken);
        addOwnerEquipmentRoutes(app, db, verifyToken);
        addAdminEquipmentRoutes(app, db, verifyToken);
        addAdminEquipmentManageRoutes(app, db, verifyToken);
        addPublicEquipmentRoutes(app, db, verifyToken);
        addRentalQuoteRoutes(app, db, verifyToken);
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

        await addFavoriteRoutes(app, db, verifyToken);

        // Temporary routes for checking role permissions.
        app.get(
            "/api/test/customer",
            verifyToken,
            verifyRenter,
            (_req, res) => {
                res.send({
                    message: "Customer access granted.",
                });
            }
        );

        app.get(
            "/api/test/owner",
            verifyToken,
            verifyOwner,
            (_req, res) => {
                res.send({
                    message: "Owner access granted.",
                });
            }
        );

        app.get(
            "/api/test/admin",
            verifyToken,
            verifyAdmin,
            (_req, res) => {
                res.send({
                    message: "Admin access granted.",
                });
            }
        );

        app.listen(port, () => {
            console.log(`Server is running on http://localhost:${port}`);
        });
    } catch (error) {
        console.error("Server startup failed:", error.message);
        process.exit(1);
    }
};

startServer();