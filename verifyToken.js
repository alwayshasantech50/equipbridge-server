import { ObjectId } from "mongodb";
import { createRemoteJWKSet, jwtVerify } from "jose";

export const createVerifyToken = (db) => {
    const usersCollection = db.collection("user");

    const authURL = process.env.BETTER_AUTH_URL;

    const publicKeys = createRemoteJWKSet(
        new URL(`${authURL}/api/auth/jwks`)
    );

    const verifyToken = async (req, res, next) => {
        const authorization = req.headers.authorization;

        if (!authorization || !authorization.startsWith("Bearer ")) {
            return res.status(401).send({
                message: "Please provide a login token.",
            });
        }

        const token = authorization.slice(7);

        let payload;

        try {
            const result = await jwtVerify(token, publicKeys, {
                issuer: authURL,
                audience: authURL,
                algorithms: ["EdDSA"],
                requiredClaims: ["exp", "sub"],
            });

            payload = result.payload;
        } catch (error) {
            const code = error.code || "";

            if (
                code.startsWith("ERR_JWT") ||
                code.startsWith("ERR_JWS") ||
                code === "ERR_JOSE_ALG_NOT_ALLOWED"
            ) {
                return res.status(401).send({
                    message: "Your token is invalid or expired. Please log in again.",
                });
            }

            console.error("Token verification unavailable:", error.message);

            return res.status(503).send({
                message: "Unable to verify your login. Please try again.",
            });
        }

        if (typeof payload.sub !== "string" || !payload.sub) {
            return res.status(401).send({
                message: "Unable to identify your account.",
            });
        }

        try {
            let userId = payload.sub;

            if (ObjectId.isValid(userId)) {
                userId = new ObjectId(userId);
            }

            const user = await usersCollection.findOne(
                { _id: userId },
                {
                    projection: {
                        name: 1,
                        email: 1,
                        role: 1,
                        image: 1,
                        phone: 1,
                        address: 1,
                    },
                }
            );

            if (!user) {
                return res.status(401).send({
                    message: "Your account was not found. Please log in again.",
                });
            }

            req.user = {
                id: payload.sub,
                name: user.name,
                email: user.email,
                role: user.role,
                image: user.image || "",
                phone: user.phone || "",
                address: user.address || "",
            };
        } catch (error) {
            console.error("Account lookup failed:", error.message);

            return res.status(503).send({
                message: "Unable to check your account. Please try again.",
            });
        }

        next();
    };

    return verifyToken;
};