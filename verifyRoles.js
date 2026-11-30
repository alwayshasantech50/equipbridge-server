export const verifyRenter = (req, res, next) => {
    if (req.user?.role !== "customer") {
        return res.status(403).send({
            message: "Only customers can access this feature.",
        });
    }

    next();
};

export const verifyOwner = (req, res, next) => {
    if (req.user?.role !== "owner") {
        return res.status(403).send({
            message: "Only equipment owners can access this feature.",
        });
    }

    next();
};

export const verifyAdmin = (req, res, next) => {
    if (req.user?.role !== "admin") {
        return res.status(403).send({
            message: "Only administrators can access this feature.",
        });
    }

    next();
};