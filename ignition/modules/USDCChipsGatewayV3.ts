import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("USDCChipsGatewayV3Module", (m) => {
    // Deploy a mock USDC token for testing (6 decimals)
    const mockUSDC = m.contract("MockUSDC");

    // Parameters for the gateway contract
    const chipsPerUSDC = 100n; // 100 chips per USDC
    const owner = m.getAccount(0);
    const initialRedeemer = m.getAccount(0);
    const initialAuthorizer = m.getAccount(0);

 

    const gateway = m.contract("USDCChipsGatewayV3", [
        mockUSDC,
        chipsPerUSDC,
        owner,
        initialRedeemer,
        initialAuthorizer,
    ]);

    return { mockUSDC, gateway };
});