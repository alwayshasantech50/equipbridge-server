import express from "express";
import { ObjectId } from "mongodb";
import { verifyRenter } from "./verifyRoles.js";
import { rentalError } from "./rentalService.js";
import { createRentalReservation } from "./rentalReservation.js";
import { createStripeCheckoutService } from "./stripeCheckout.js";
import { createRentalPaymentHandler } from "./rentalPayment.js";

export const addStripeRoutes = async (
    app,
    db,
    client,
    verifyToken
) => {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!webhookSecret?.startsWith("whsec_")) {
        throw new Error(
            "STRIPE_WEBHOOK_SECRET is missing or invalid."
        );
    }

    const holdsCollection = db.collection("rentalHolds");
    const bookingsCollection = db.collection("bookings");

    const reserveRental = await createRentalReservation(
        db,
        client
    );

    const { stripe, createCheckout, clientURL } =
        createStripeCheckoutService(db);

    const handleCheckout = await createRentalPaymentHandler(
        db,
        client
    );

    const sendError = (res, error) => {
        if (!error.status) {
            console.error("Checkout operation failed:", {
                message: error.message,
                type: error.type,
                code: error.code,
                statusCode: error.statusCode,
                requestId: error.requestId,

                networkCode:
                    error.cause?.code ||
                    error.detail?.code ||
                    error.raw?.detail?.code,

                networkMessage:
                    error.cause?.message ||
                    error.detail?.message ||
                    error.raw?.detail?.message,
            });
        }

        res.set("Cache-Control", "no-store");

        return res.status(error.status || 503).send({
            message: error.status
                ? error.message
                : "Unable to verify checkout. Please try again.",

            holdId: error.holdId || null,
        });
    };

    const getOwnHold = async (userId, holdId) => {
        if (!ObjectId.isValid(holdId)) {
            throw rentalError(400, "Invalid checkout ID.");
        }

        const hold = await holdsCollection.findOne({
            _id: new ObjectId(holdId),
            userId,
        });

        if (!hold) {
            throw rentalError(
                404,
                "Checkout not found in your account."
            );
        }

        return hold;
    };

    const getCheckoutStatus = async (
        userId,
        holdId,
        cancel = false
    ) => {
        let hold = await getOwnHold(userId, holdId);
        let checkout = null;

        if (hold.status === "pending") {
            checkout = await createCheckout(hold);

            if (cancel && checkout.status === "open") {
                try {
                    checkout =
                        await stripe.checkout.sessions.expire(
                            checkout.id
                        );
                } catch {
                    // Payment may have finished during cancellation.
                    checkout =
                        await stripe.checkout.sessions.retrieve(
                            checkout.id
                        );
                }
            }

            await handleCheckout(checkout);

            if (cancel && checkout.status === "open") {
                throw rentalError(
                    503,
                    "Checkout could not be cancelled. Please try again."
                );
            }

            hold = await getOwnHold(userId, holdId);
        }

        const booking =
            hold.status === "paid"
                ? await bookingsCollection.findOne({
                    _id: hold._id,
                    customerId: userId,
                })
                : null;

        if (hold.status === "paid" && !booking) {
            throw new Error(
                "The paid reservation has no booking record."
            );
        }

        const checkoutOpen =
            hold.status === "pending" &&
            checkout?.status === "open";

        return {
            holdId: hold._id,
            status: hold.status,

            equipmentId: hold.equipmentId,
            equipmentName: hold.equipmentName,

            startDate: hold.startDate,
            endDate: hold.endDate,
            quantity: hold.quantity,

            totalAmount: hold.totalAmount,
            currency: hold.currency,

            expiresAt: hold.expiresAt || null,

            checkoutURL: checkoutOpen
                ? checkout.url
                : null,

            canCancel: checkoutOpen,

            bookingId: booking?._id || null,
            transactionId: booking?.transactionId || null,
        };
    };

    // Stripe needs the original request body for verification.
    app.post(
        "/api/stripe/webhook",
        express.raw({
            type: "application/json",
            limit: "1mb",
        }),
        async (req, res) => {
            let event;

            try {
                event = stripe.webhooks.constructEvent(
                    req.body,
                    req.headers["stripe-signature"],
                    webhookSecret
                );
            } catch {
                return res.status(400).send({
                    message: "Invalid Stripe webhook signature.",
                });
            }

            const handledEvents = [
                "checkout.session.completed",
                "checkout.session.async_payment_succeeded",
                "checkout.session.expired",
            ];

            if (
                !handledEvents.includes(event.type) ||
                event.data.object.metadata?.app !== "equipbridge"
            ) {
                return res.send({
                    received: true,
                });
            }

            try {
                // Fetch current Stripe state rather than trusting
                // the delivery order of webhook events.
                const checkout =
                    await stripe.checkout.sessions.retrieve(
                        event.data.object.id
                    );

                await handleCheckout(checkout);

                res.send({
                    received: true,
                });
            } catch (error) {
                console.error(
                    "Stripe webhook processing failed:",
                    error.message
                );

                res.status(500).send({
                    message: "Unable to process this payment event.",
                });
            }
        }
    );

    app.post(
        "/api/checkout",
        verifyToken,
        verifyRenter,
        express.json({ limit: "20kb" }),
        async (req, res) => {
            let hold;

            try {
                const {
                    equipmentId,
                    rental,
                    requestId,
                } = req.body || {};

                hold = await reserveRental(
                    req.user,
                    equipmentId,
                    rental || {},
                    requestId
                );

                const result = await getCheckoutStatus(
                    req.user.id,
                    hold._id.toString()
                );

                res.set("Cache-Control", "no-store");

                res.send({
                    holdId: hold._id,

                    url:
                        result.checkoutURL ||
                        clientURL +
                        "/payment/status/" +
                        hold._id.toString(),
                });
            } catch (error) {
                if (hold) {
                    error.holdId = hold._id.toString();
                }

                sendError(res, error);
            }
        }
    );

    // Keep this route before /api/checkout/:id.
    app.get(
        "/api/checkout/current",
        verifyToken,
        async (req, res) => {
            try {
                const hold = await holdsCollection.findOne(
                    {
                        userId: req.user.id,
                        status: "pending",
                    },
                    {
                        projection: {
                            _id: 1,
                        },
                    }
                );

                res.set("Cache-Control", "no-store");

                res.send({
                    holdId: hold?._id || null,
                });
            } catch (error) {
                sendError(res, error);
            }
        }
    );

    app.get(
        "/api/checkout/:id",
        verifyToken,
        async (req, res) => {
            try {
                const result = await getCheckoutStatus(
                    req.user.id,
                    req.params.id
                );

                res.set("Cache-Control", "no-store");
                res.send(result);
            } catch (error) {
                sendError(res, error);
            }
        }
    );

    app.post(
        "/api/checkout/:id/cancel",
        verifyToken,
        async (req, res) => {
            try {
                const result = await getCheckoutStatus(
                    req.user.id,
                    req.params.id,
                    true
                );

                res.set("Cache-Control", "no-store");
                res.send(result);
            } catch (error) {
                sendError(res, error);
            }
        }
    );
};