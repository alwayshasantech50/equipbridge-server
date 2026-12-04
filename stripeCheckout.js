import Stripe from "stripe";
import { rentalError } from "./rentalService.js";

export const checkCheckoutSession = (checkout, hold) => {
    if (
        checkout.livemode !== false ||
        checkout.mode !== "payment" ||
        checkout.metadata?.app !== "equipbridge" ||
        checkout.metadata?.holdId !== hold._id.toString() ||
        checkout.metadata?.userId !== hold.userId ||
        checkout.client_reference_id !== hold._id.toString() ||
        checkout.currency !== hold.currency ||
        checkout.amount_total !== hold.totalCents ||
        (
            hold.stripeSessionId &&
            hold.stripeSessionId !== checkout.id
        )
    ) {
        throw new Error(
            "Stripe Checkout does not match the saved rental."
        );
    }
};

export const createStripeCheckoutService = (db) => {
    const secretKey = process.env.STRIPE_SECRET_KEY;

    const clientURL = (process.env.CLIENT_URL || "")
        .replace(/\/+$/, "");

    if (!secretKey?.startsWith("sk_test_")) {
        throw new Error(
            "STRIPE_SECRET_KEY must contain your Stripe test secret key."
        );
    }

    if (
        !clientURL.startsWith("http://") &&
        !clientURL.startsWith("https://")
    ) {
        throw new Error(
            "CLIENT_URL must contain your client website URL."
        );
    }

    const stripe = new Stripe(secretKey, {
        maxNetworkRetries: 2,
        timeout: 20000,
    });

    const holdsCollection = db.collection("rentalHolds");

    const createCheckout = async (hold) => {
        // Reuse an existing Stripe session.
        if (hold.stripeSessionId) {
            const checkout = await stripe.checkout.sessions.retrieve(
                hold.stripeSessionId
            );

            checkCheckoutSession(checkout, hold);

            return checkout;
        }

        if (hold.status !== "pending") {
            throw rentalError(
                409,
                "This reservation is no longer awaiting payment."
            );
        }

        // Avoid creating another session for an old,
        // unresolved attempt after Stripe's retry window.
        const age = Date.now() - new Date(hold.createdAt).getTime();

        if (age > 23 * 60 * 60 * 1000) {
            const error = rentalError(
                503,
                "This older checkout needs payment verification. Contact support before retrying."
            );

            error.holdId = hold._id.toString();

            throw error;
        }

        const statusURL =
            clientURL + "/payment/status/" + hold._id.toString();

        const checkout = await stripe.checkout.sessions.create(
            {
                mode: "payment",

                allowed_payment_method_types: ["card"],

                // Keep our saved USD amount unchanged.
                adaptive_pricing: {
                    enabled: false,
                },

                customer_email: hold.customerEmail,

                client_reference_id: hold._id.toString(),

                metadata: {
                    app: "equipbridge",
                    holdId: hold._id.toString(),
                    userId: hold.userId,
                },

                line_items: [
                    {
                        price_data: {
                            currency: hold.currency,

                            // This already includes duration and quantity.
                            unit_amount: hold.totalCents,

                            product_data: {
                                name: hold.equipmentName,

                                description:
                                    hold.days +
                                    " rental days; " +
                                    hold.quantity +
                                    " units; " +
                                    hold.periods +
                                    " " +
                                    hold.rentalType +
                                    " periods",
                            },
                        },

                        quantity: 1,
                    },
                ],

                success_url: statusURL,
                cancel_url: statusURL,
            },
            {
                idempotencyKey:
                    "equipbridge-checkout-v2-" + hold._id.toString(),
            }
        );

        checkCheckoutSession(checkout, hold);

        await holdsCollection.updateOne(
            {
                _id: hold._id,
            },
            {
                $set: {
                    stripeSessionId: checkout.id,

                    expiresAt: new Date(
                        checkout.expires_at * 1000
                    ),

                    updatedAt: new Date(),
                },
            }
        );

        return checkout;
    };

    return {
        stripe,
        createCheckout,
        clientURL,
    };
};