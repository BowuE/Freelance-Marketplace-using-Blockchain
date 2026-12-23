import { expect } from "chai";
import hre from "hardhat";
import { parseEther } from "ethers";

describe("EscrowMarketplace", function () {
  const jobId = 1n;
  const amount = parseEther("0.05");

  async function deployEscrowMarketplace() {
    const { ethers } = await hre.network.create();

    const [client, freelancer, outsider] = await ethers.getSigners();

    const escrowMarketplace = await ethers.deployContract(
      "EscrowMarketplace"
    );

    return {
      escrowMarketplace,
      client,
      freelancer,
      outsider,
    };
  }

  it("Creates an escrow correctly", async function () {
    const {
      escrowMarketplace,
      client,
      freelancer,
    } = await deployEscrowMarketplace();

    await expect(
      escrowMarketplace
        .connect(client)
        .createJobEscrow(
          jobId,
          await freelancer.getAddress(),
          amount
        )
    )
      .to.emit(escrowMarketplace, "EscrowCreated")
      .withArgs(
        0n,
        jobId,
        await client.getAddress(),
        await freelancer.getAddress(),
        amount
      );

    const escrow = await escrowMarketplace.getEscrow(0);

    expect(escrow.id).to.equal(0n);
    expect(escrow.jobId).to.equal(jobId);
    expect(escrow.client).to.equal(await client.getAddress());
    expect(escrow.freelancer).to.equal(await freelancer.getAddress());
    expect(escrow.amount).to.equal(amount);
    expect(escrow.status).to.equal(0n);
    expect(escrow.exists).to.equal(true);
  });

  it("Allows only the client to fund an escrow", async function () {
    const {
      escrowMarketplace,
      client,
      freelancer,
      outsider,
    } = await deployEscrowMarketplace();

    await escrowMarketplace
      .connect(client)
      .createJobEscrow(
        jobId,
        await freelancer.getAddress(),
        amount
      );

    await expect(
      escrowMarketplace
        .connect(outsider)
        .fundEscrow(0, { value: amount })
    ).to.be.revertedWith("Only the client can call this");

    await expect(
      escrowMarketplace
        .connect(client)
        .fundEscrow(0, { value: amount })
    )
      .to.emit(escrowMarketplace, "EscrowFunded")
      .withArgs(0n, amount);

    const escrow = await escrowMarketplace.getEscrow(0);

    expect(escrow.status).to.equal(1n);
  });

  it("Does not allow an incorrect funding amount", async function () {
    const {
      escrowMarketplace,
      client,
      freelancer,
    } = await deployEscrowMarketplace();

    await escrowMarketplace
      .connect(client)
      .createJobEscrow(
        jobId,
        await freelancer.getAddress(),
        amount
      );

    const incorrectAmount = parseEther("0.01");
    
    await expect(
      escrowMarketplace
        .connect(client)
        .fundEscrow(0, { value: incorrectAmount })
    ).to.be.revertedWith("Incorrect ETH amount");
  });

  it("Allows only the assigned freelancer to submit work", async function () {
    const {
      escrowMarketplace,
      client,
      freelancer,
      outsider,
    } = await deployEscrowMarketplace();

    await escrowMarketplace
      .connect(client)
      .createJobEscrow(
        jobId,
        await freelancer.getAddress(),
        amount
      );

    await escrowMarketplace
      .connect(client)
      .fundEscrow(0, { value: amount });

    await expect(
      escrowMarketplace
        .connect(outsider)
        .markWorkSubmitted(0)
    ).to.be.revertedWith("Only the freelancer can call this");

    await expect(
      escrowMarketplace
        .connect(freelancer)
        .markWorkSubmitted(0)
    )
      .to.emit(escrowMarketplace, "WorkSubmitted")
      .withArgs(0n);

    const escrow = await escrowMarketplace.getEscrow(0);

    expect(escrow.status).to.equal(2n);
  });

  it("Releases payment to the freelancer after work submission", async function () {
    const {
      escrowMarketplace,
      client,
      freelancer,
    } = await deployEscrowMarketplace();

    await escrowMarketplace
      .connect(client)
      .createJobEscrow(
        jobId,
        await freelancer.getAddress(),
        amount
      );

    await escrowMarketplace
      .connect(client)
      .fundEscrow(0, { value: amount });

    await escrowMarketplace
      .connect(freelancer)
      .markWorkSubmitted(0);

    await expect(
      escrowMarketplace
        .connect(client)
        .releasePayment(0)
    )
      .to.emit(escrowMarketplace, "PaymentReleased")
      .withArgs(
        0n,
        await freelancer.getAddress(),
        amount
      );

    const escrow = await escrowMarketplace.getEscrow(0);

    expect(escrow.status).to.equal(3n);
  });
    it("Allows the client to refund a funded escrow before work submission", async function () {
    const {
      escrowMarketplace,
      client,
      freelancer,
    } = await deployEscrowMarketplace();

    await escrowMarketplace
      .connect(client)
      .createJobEscrow(
        jobId,
        await freelancer.getAddress(),
        amount
      );

    await escrowMarketplace
      .connect(client)
      .fundEscrow(0, { value: amount });

    await expect(
      escrowMarketplace
        .connect(client)
        .refundClient(0)
    )
      .to.emit(escrowMarketplace, "ClientRefunded")
      .withArgs(
        0n,
        await client.getAddress(),
        amount
      );

    const escrow = await escrowMarketplace.getEscrow(0);

    expect(escrow.status).to.equal(4n);
  });
  it("Does not allow a client to create an escrow for themselves", async function () {
  const { escrowMarketplace, client } = await deployEscrowMarketplace();

  await expect(
    escrowMarketplace
      .connect(client)
      .createJobEscrow(
        jobId,
        await client.getAddress(),
        amount,
      ),
  ).to.be.revertedWith("Client cannot be freelancer");
});

it("Does not allow payment release before work submission", async function () {
  const {
    escrowMarketplace,
    client,
    freelancer,
  } = await deployEscrowMarketplace();

  await escrowMarketplace
    .connect(client)
    .createJobEscrow(
      jobId,
      await freelancer.getAddress(),
      amount,
    );

  await escrowMarketplace
    .connect(client)
    .fundEscrow(0, { value: amount });

  await expect(
    escrowMarketplace.connect(client).releasePayment(0),
  ).to.be.revertedWith("Work must be Submitted first");
});

it("Does not allow a refund after work submission", async function () {
  const {
    escrowMarketplace,
    client,
    freelancer,
  } = await deployEscrowMarketplace();

  await escrowMarketplace
    .connect(client)
    .createJobEscrow(
      jobId,
      await freelancer.getAddress(),
      amount,
    );

  await escrowMarketplace
    .connect(client)
    .fundEscrow(0, { value: amount });

  await escrowMarketplace
    .connect(freelancer)
    .markWorkSubmitted(0);

  await expect(
    escrowMarketplace.connect(client).refundClient(0),
  ).to.be.revertedWith("Only funded escrow can be refunded");
});
});