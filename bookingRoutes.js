import {
    verifyRenter,
    verifyOwner,
} from "./verifyRoles.js";

export const addBookingRoutes = async (
    app,
    db,
    verifyToken
) => {
    const bookingsCollection = db.collection("bookings");

    await bookingsCollection.createIndex({
        customerId: 1,
        bookingDate: -1,
    });

    await bookingsCollection.createIndex({
        ownerId: 1,
        bookingDate: -1,
    });

    app.get(
        "/api/customer/bookings",
        verifyToken,
        verifyRenter,
        async (req, res) => {
            try {
                const bookings = await bookingsCollection
                    .find({
                        customerId: req.user.id,
                    })
                    .project({
                        equipmentName: 1,
                        startDate: 1,
                        endDate: 1,
                        bookingDate: 1,
                        quantity: 1,
                        totalAmount: 1,
                        currency: 1,
                        paymentStatus: 1,
                        bookingStatus: 1,
                        holdId: 1,
                    })
                    .sort({
                        bookingDate: -1,
                        _id: -1,
                    })
                    .toArray();

                res.set("Cache-Control", "no-store");
                res.send(bookings);
            } catch (error) {
                console.error(
                    "Load customer bookings failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to load your bookings. Please try again.",
                });
            }
        }
    );

    app.get(
        "/api/owner/rentals",
        verifyToken,
        verifyOwner,
        async (req, res) => {
            try {
                const rentals = await bookingsCollection
                    .find({
                        ownerId: req.user.id,
                    })
                    .project({
                        customerName: 1,
                        customerEmail: 1,
                        contactNumber: 1,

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
                    "Load owner rentals failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to load your equipment rentals. Please try again.",
                });
            }
        }
    );
};