import { ObjectId } from "mongodb";
import { checkCheckoutSession } from "./stripeCheckout.js";

export const createRentalPaymentHandler = async (db, client) => {
    const equipmentCollection = db.collection("equipment");
    const holdsCollection = db.collection("rentalHolds");
    const bookingsCollection = db.collection("bookings");
    const paymentsCollection = db.collection("payments");

    // A Stripe session can produce only one booking.
    await bookingsCollection.createIndex(
        { stripeSessionId: 1 },
        {
            unique: true,
            partialFilterExpression: {
                stripeSessionId: { $type: "string" },
            },
        }
    );

    // A Stripe session can produce only one payment record.
    await paymentsCollection.createIndex(
        { stripeSessionId: 1 },
        {
            unique: true,
            partialFilterExpression: {
                stripeSessionId: { $type: "string" },
            },
        }
    );

    const handleCheckout = async (checkout) => {
        const holdId = checkout.metadata?.holdId;

        if (
            checkout.metadata?.app !== "equipbridge" ||
            !ObjectId.isValid(holdId)
        ) {
            return;
        }

        const originalHold = await holdsCollection.findOne({
            _id: new ObjectId(holdId),
        });

        if (!originalHold) {
            throw new Error(
                "The reservation for this Stripe payment was not found."
            );
        }

        checkCheckoutSession(checkout, originalHold);

        const paid =
            checkout.status === "complete" &&
            checkout.payment_status === "paid";

        const expired =
            checkout.status === "expired" &&
            checkout.payment_status !== "paid";

        // An open or unpaid session cannot confirm a booking.
        if (!paid && !expired) {
            return;
        }

        const transactionId =
            typeof checkout.payment_intent === "string"
                ? checkout.payment_intent
                : checkout.payment_intent?.id;

        if (paid && !transactionId) {
            throw new Error(
                "The paid Stripe session has no transaction ID."
            );
        }

        const session = client.startSession();

        try {
            await session.withTransaction(
                async () => {
                    // Use the same equipment lock as stock reservation.
                    const equipmentResult =
                        await equipmentCollection.updateOne(
                            {
                                _id: originalHold.equipmentId,
                            },
                            {
                                $inc: {
                                    rentalLockVersion: 1,
                                },
                            },
                            { session }
                        );

                    if (equipmentResult.matchedCount === 0) {
                        throw new Error(
                            "The reserved equipment was not found."
                        );
                    }

                    const hold = await holdsCollection.findOne(
                        {
                            _id: originalHold._id,
                        },
                        { session }
                    );

                    if (!hold) {
                        throw new Error(
                            "The rental reservation was not found."
                        );
                    }

                    checkCheckoutSession(checkout, hold);

                    // Payment has already been processed.
                    if (hold.status === "paid") {
                        return;
                    }

                    const now = new Date();

                    if (paid) {
                        if (hold.status !== "pending") {
                            throw new Error(
                                "A paid checkout refers to a reservation that was already released."
                            );
                        }

                        const booking = {
                            _id: hold._id,
                            holdId: hold._id,

                            equipmentId: hold.equipmentId,
                            equipmentName: hold.equipmentName,
                            equipmentImage: hold.equipmentImage,

                            ownerId: hold.ownerId,
                            ownerName: hold.ownerName,
                            ownerEmail: hold.ownerEmail,

                            customerId: hold.userId,
                            customerName: hold.customerName,
                            customerEmail: hold.customerEmail,

                            startDate: hold.startDate,
                            endDate: hold.endDate,
                            quantity: hold.quantity,

                            days: hold.days,
                            periods: hold.periods,
                            rentalType: hold.rentalType,

                            unitPriceCents: hold.unitPriceCents,
                            totalCents: hold.totalCents,
                            totalAmount: hold.totalAmount,
                            currency: hold.currency,

                            contactNumber: hold.contactNumber,
                            deliveryAddress: hold.deliveryAddress,
                            notes: hold.notes,

                            stripeSessionId: checkout.id,
                            transactionId,

                            paymentStatus: "paid",
                            bookingStatus: "confirmed",

                            bookingDate: now,
                            createdAt: now,
                            updatedAt: now,
                        };

                        await bookingsCollection.insertOne(
                            booking,
                            { session }
                        );

                        await paymentsCollection.insertOne(
                            {
                                _id: hold._id,
                                bookingId: booking._id,

                                customerId: hold.userId,
                                ownerId: hold.ownerId,
                                equipmentId: hold.equipmentId,

                                stripeSessionId: checkout.id,
                                transactionId,

                                totalCents: hold.totalCents,
                                totalAmount: hold.totalAmount,
                                currency: hold.currency,

                                paymentStatus: "paid",
                                livemode: checkout.livemode,
                                paidAt: now,
                            },
                            { session }
                        );

                        await holdsCollection.updateOne(
                            {
                                _id: hold._id,
                            },
                            {
                                $set: {
                                    status: "paid",
                                    bookingId: booking._id,
                                    stripeSessionId: checkout.id,
                                    updatedAt: now,
                                },
                            },
                            { session }
                        );

                        await equipmentCollection.updateOne(
                            {
                                _id: hold.equipmentId,
                            },
                            {
                                $set: {
                                    rentalProtected: true,
                                },
                            },
                            { session }
                        );

                        return;
                    }

                    // Release stock only after Stripe confirms expiration.
                    if (hold.status === "pending") {
                        await holdsCollection.updateOne(
                            {
                                _id: hold._id,
                            },
                            {
                                $set: {
                                    status: "expired",
                                    stripeSessionId: checkout.id,
                                    updatedAt: now,
                                },
                            },
                            { session }
                        );
                    }

                    const anotherHold =
                        await holdsCollection.findOne(
                            {
                                equipmentId: hold.equipmentId,
                                status: "pending",
                            },
                            { session }
                        );

                    const rentalHistory =
                        await bookingsCollection.findOne(
                            {
                                equipmentId: hold.equipmentId,
                            },
                            { session }
                        );

                    await equipmentCollection.updateOne(
                        {
                            _id: hold.equipmentId,
                        },
                        {
                            $set: {
                                rentalProtected: Boolean(
                                    anotherHold || rentalHistory
                                ),
                            },
                        },
                        { session }
                    );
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
    };

    return handleCheckout;
};