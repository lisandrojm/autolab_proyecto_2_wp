import { Response } from "express";
import { correoRegistrado } from "../services/cuentas.js";
import { TenantRequest } from "../middleware/tenant.js";

export const checkEmailAvailability = async (req: TenantRequest, res: Response): Promise<void> => {
  try {
    const { email } = req.query;
    const tenantId = req.tenantObjectId!;

    if (!email || typeof email !== 'string') {
      res.status(400).json({ error: "Email is required" });
      return;
    }

    const ocupado = await correoRegistrado(email, tenantId);
    
    res.json({ available: !ocupado });
  } catch (error) {
    console.error("Check email availability error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};
