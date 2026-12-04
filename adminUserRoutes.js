import { ObjectId } from "mongodb";
import { verifyAdmin } from "./verifyRoles.js";

const userError = (status, message) => {
    const error = new Error(message);

    error.status = status;

    return error;
};

export const addAdminUserRoutes = async (
    app,
    db,
    client,
    verifyToken
) => {
    const usersCollection = db.collection("user");
    const locksCollection = db.collection("platformLocks");

    const allowedRoles = [
        "customer",
        "owner",
        "admin",
    ];

    // Role changes share one lock to prevent conflicting updates.
    await locksCollection.updateOne(
        {
            _id: "user-role-management",
        },
        {
            $setOnInsert: {
                version: 0,
            },
        },
        {
            upsert: true,
        }
    );

    app.get(
        "/api/admin/users",
        verifyToken,
        verifyAdmin,
        async (req, res) => {
            try {
                const users = await usersCollection
                    .find({})
                    .project({
                        name: 1,
                        email: 1,
                        role: 1,
                        createdAt: 1,
                    })
                    .sort({
                        createdAt: -1,
                        _id: -1,
                    })
                    .toArray();

                res.set("Cache-Control", "no-store");
                res.send(users);
            } catch (error) {
                console.error(
                    "Load users failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to load users. Please try again.",
                });
            }
        }
    );

    app.patch(
        "/api/admin/users/:id/role",
        verifyToken,
        verifyAdmin,
        async (req, res) => {
            try {
                const id = req.params.id;

                const {
                    role,
                    previousRole,
                } = req.body || {};

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid user ID.",
                    });
                }

                if (!ObjectId.isValid(req.user.id)) {
                    return res.status(401).send({
                        message:
                            "Unable to identify your account. Please log in again.",
                    });
                }

                if (
                    !allowedRoles.includes(role) ||
                    !allowedRoles.includes(previousRole)
                ) {
                    return res.status(400).send({
                        message:
                            "Please select a valid user role.",
                    });
                }

                const targetId = new ObjectId(id);
                const adminId = new ObjectId(req.user.id);

                if (targetId.equals(adminId)) {
                    return res.status(409).send({
                        message:
                            "You cannot change your own role.",
                    });
                }

                const session = client.startSession();

                let result;

                try {
                    result = await session.withTransaction(
                        async () => {
                            // Serialize role changes across Admin accounts.
                            const lock = await locksCollection.updateOne(
                                {
                                    _id: "user-role-management",
                                },
                                {
                                    $inc: {
                                        version: 1,
                                    },
                                },
                                { session }
                            );

                            if (lock.matchedCount === 0) {
                                throw userError(
                                    503,
                                    "Role management is unavailable. Please try again."
                                );
                            }

                            // Recheck the acting Admin inside the transaction.
                            const admin = await usersCollection.findOne(
                                {
                                    _id: adminId,
                                    role: "admin",
                                },
                                { session }
                            );

                            if (!admin) {
                                throw userError(
                                    403,
                                    "Your account no longer has Admin access."
                                );
                            }

                            const target = await usersCollection.findOne(
                                {
                                    _id: targetId,
                                },
                                { session }
                            );

                            if (!target) {
                                throw userError(
                                    404,
                                    "User not found."
                                );
                            }

                            if (target.role !== previousRole) {
                                throw userError(
                                    409,
                                    "This user's role changed. Refresh the list before updating."
                                );
                            }

                            if (target.role === role) {
                                return {
                                    message:
                                        "This user already has that role.",
                                };
                            }

                            if (
                                target.role === "admin" &&
                                role !== "admin"
                            ) {
                                const adminCount =
                                    await usersCollection.countDocuments(
                                        {
                                            role: "admin",
                                        },
                                        { session }
                                    );

                                if (adminCount <= 1) {
                                    throw userError(
                                        409,
                                        "The platform must keep at least one Admin."
                                    );
                                }
                            }

                            const update =
                                await usersCollection.updateOne(
                                    {
                                        _id: targetId,
                                        role: previousRole,
                                    },
                                    {
                                        $set: {
                                            role,
                                            updatedAt: new Date(),
                                        },
                                    },
                                    { session }
                                );

                            if (update.matchedCount === 0) {
                                throw userError(
                                    409,
                                    "This account changed. Refresh the user list."
                                );
                            }

                            return {
                                message:
                                    "User role updated successfully.",
                            };
                        },
                        {
                            readConcern: {
                                level: "snapshot",
                            },
                            writeConcern: {
                                w: "majority",
                            },
                            readPreference: "primary",
                        }
                    );
                } finally {
                    await session.endSession();
                }

                res.set("Cache-Control", "no-store");
                res.send(result);
            } catch (error) {
                if (!error.status) {
                    console.error(
                        "Update user role failed:",
                        error.message
                    );
                }

                res.status(error.status || 500).send({
                    message: error.status
                        ? error.message
                        : "Unable to update the user role. Please try again.",
                });
            }
        }
    );
};