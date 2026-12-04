import { ObjectId } from "mongodb";
import { verifyAdmin } from "./verifyRoles.js";

export const addAdminRentalRoutes = async (
    app,
    db,
    verifyToken
) => {
    const bookingsCollection = db.collection("bookings");

    await bookingsCollection.createIndex({
        bookingDate: -1,
    });

    app.get(
        "/api/admin/rentals",
        verifyToken,
        verifyAdmin,
        async (req, res) => {
            try {
                const rentals = await bookingsCollection
                    .find({})
                    .project({
                        customerName: 1,
                        customerEmail: 1,

                        ownerName: 1,
                        ownerEmail: 1,

                        equipmentName: 1,
                        startDate: 1,
                        endDate: 1,
                        days: 1,
                        quantity: 1,
                        bookingDate: 1,

                        totalAmount: 1,
                        currency: 1,
                        paymentStatus: 1,
                        bookingStatus: 1,
                    })
                    .sort({
                        bookingDate: -1,
                        _id: -1,
                    })
                    .toArray();

                res.set("Cache-Control", "no-store");
                res.send(rentals);
            } catch (error) {
                console.error(
                    "Load admin rentals failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to load rental activity. Please try again.",
                });
            }
        }
    );

    app.patch(
        "/api/admin/rentals/:id/status",
        verifyToken,
        verifyAdmin,
        async (req, res) => {
            try {
                const id = req.params.id;
                const { status } = req.body || {};

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid rental ID.",
                    });
                }

                if (status !== "active" && status !== "completed") {
                    return res.status(400).send({
                        message:
                            "Please choose Active or Completed.",
                    });
                }

                const today = new Date();

                today.setUTCHours(0, 0, 0, 0);

                const filter = {
                    _id: new ObjectId(id),
                    paymentStatus: "paid",
                };

                if (status === "active") {
                    filter.bookingStatus = "confirmed";

                    // Activation is allowed during the rental period.
                    filter.startDate = { $lte: today };
                    filter.endDate = { $gt: today };
                } else {
                    filter.bookingStatus = {
                        $in: ["confirmed", "active"],
                    };

                    // Completion cannot release a future reservation.
                    filter.endDate = { $lte: today };
                }

                const result = await bookingsCollection.updateOne(
                    filter,
                    {
                        $set: {
                            bookingStatus: status,
                            updatedAt: new Date(),
                        },
                    }
                );

                if (result.matchedCount === 0) {
                    return res.status(409).send({
                        message:
                            "This rental was not found, changed, or is not eligible for that status. Refresh the list.",
                    });
                }

                res.send({
                    message:
                        status === "active"
                            ? "Rental marked as Active."
                            : "Rental marked as Completed.",
                });
            } catch (error) {
                console.error(
                    "Update rental status failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to update the rental status. Please try again.",
                });
            }
        }
    );
};