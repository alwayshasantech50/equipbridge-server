import { verifyRenter } from "./verifyRoles.js";
import { getRentalQuote } from "./rentalService.js";

export const addRentalQuoteRoutes = (app, db, verifyToken) => {
    app.post(
        "/api/equipment/:id/quote",
        verifyToken,
        verifyRenter,
        async (req, res) => {
            try {
                const quote = await getRentalQuote(
                    db,
                    req.params.id,
                    req.body || {}
                );

                // Keep the internal equipment document out of the response.
                const result = { ...quote };

                delete result.equipment;

                res.set("Cache-Control", "no-store");

                res.send(result);
            } catch (error) {
                if (!error.status) {
                    console.error(
                        "Rental quote failed:",
                        error.message
                    );
                }

                res.status(error.status || 500).send({
                    message: error.status
                        ? error.message
                        : "Unable to check this rental. Please try again.",
                });
            }
        }
    );
};