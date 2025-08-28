// We don't have Ethereum specific assertions in Hardhat 3 yet
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";

describe("USDCChipsGatewayV3", async function () {
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();

  it("Should deploy MockUSDC and USDCChipsGatewayV3 contracts", async function () {
    // Deploy MockUSDC contract
    const mockUSDC = await viem.deployContract("contracts/MockUSDC.sol:MockUSDC");
    assert.ok(mockUSDC.address, "MockUSDC should be deployed");

    // Get accounts
    const accounts = await viem.getWalletClients();
    const owner = accounts[0].account;
    const redeemer = accounts[1].account;
    const authorizer = accounts[2].account;

    // Deploy USDCChipsGatewayV3 contract
    const chipsPerUSDC = 100n;
    const gateway = await viem.deployContract("USDCChipsGatewayV3", [
      mockUSDC.address,
      chipsPerUSDC,
      owner.address,
      redeemer.address,
      authorizer.address,
    ]);

    assert.ok(gateway.address, "USDCChipsGatewayV3 should be deployed");

    // Verify initial parameters
    // Convert both addresses to lowercase for comparison
    const gatewayUSDC = await publicClient.readContract({
      address: gateway.address,
      abi: gateway.abi,
      functionName: 'usdc',
      args: []
    });
    assert.equal((gatewayUSDC as string).toLowerCase(), mockUSDC.address.toLowerCase(), "USDC address should match");

    const gatewayRate = await publicClient.readContract({
      address: gateway.address,
      abi: gateway.abi,
      functionName: 'chipsPerUSDC',
      args: []
    });
    assert.equal(gatewayRate, chipsPerUSDC, "Chips per USDC should match");
  });

  it("Should allow buying chips with USDC", async function () {
    // Deploy contracts
    const mockUSDC = await viem.deployContract("contracts/MockUSDC.sol:MockUSDC");
    const chipsPerUSDC = 100n;
    const accounts = await viem.getWalletClients();
    const owner = accounts[0].account;
    const player = accounts[3].account;

    const gateway = await viem.deployContract("USDCChipsGatewayV3", [
      mockUSDC.address,
      chipsPerUSDC,
      owner.address,
      owner.address, // redeemer
      owner.address, // authorizer
    ]);

    // Mint some USDC to the player
    const [playerClient] = await viem.getWalletClients();
    await playerClient.writeContract({
      address: mockUSDC.address,
      abi: mockUSDC.abi,
      functionName: 'mint',
      args: [player.address, 1000n * 10n**6n], // 1000 USDC
    });

    // Approve gateway to spend player's USDC
    await playerClient.writeContract({
      address: mockUSDC.address,
      abi: mockUSDC.abi,
      functionName: 'approve',
      args: [gateway.address, 100n * 10n**6n],
    });

    // Buy chips
    await playerClient.writeContract({
      address: gateway.address,
      abi: gateway.abi,
      functionName: 'buyChips',
      args: [100n * 10n**6n, "0x" + "1".repeat(64) as `0x${string}`,12345n],
    });

    // Check contract balance
    const contractBalance = await publicClient.readContract({
      address: mockUSDC.address,
      abi: mockUSDC.abi,
      functionName: 'balanceOf',
      args: [gateway.address],
    });
    assert.equal(contractBalance, 100n * 10n**6n, "Contract should have 100 USDC");
  });
});