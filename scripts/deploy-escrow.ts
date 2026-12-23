import { network } from "hardhat";

async function main() {
  const { ethers } = await network.connect();

  const escrowMarketplace = await ethers.deployContract(
    "EscrowMarketplace",
  );

  await escrowMarketplace.waitForDeployment();

  const contractAddress = await escrowMarketplace.getAddress();

  console.log("EscrowMarketplace deployed successfully.");
  console.log("Network: Sepolia");
  console.log("Contract address:", contractAddress);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});