// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

contract EscrowMarketplace {
    enum EscrowStatus {
        Created,
        Funded,
        Submitted,
        Released,
        Refunded
    }

    struct Escrow {
        uint256 id;
        uint256 jobId;
        address client;
        address freelancer;
        uint256 amount;
        EscrowStatus status;
        bool exists;
    }

    uint256 public escrowCount;

    mapping(uint256 => Escrow) private escrows;

    event EscrowCreated(
        uint256 indexed escrowId,
        uint256 indexed jobId,
        address indexed client,
        address freelancer,
        uint256 amount
    );

    event EscrowFunded(
        uint256 indexed escrowId,
        uint256 amount
    );

    event WorkSubmitted(
        uint256 indexed escrowId
    );

    event PaymentReleased(
        uint256 indexed escrowId,
        address indexed freelancer,
        uint256 amount
    );

    event ClientRefunded(
        uint256 indexed escrowId,
        address indexed client,
        uint256 amount
    );

    modifier escrowExists(uint256 escrowId) {
        require(escrows[escrowId].exists, "Escrow does not exist");
        _;
    }

    modifier onlyClient(uint256 escrowId) {
        require(
            msg.sender == escrows[escrowId].client,
            "Only the client can call this"
        );
        _;
    }

    modifier onlyFreelancer(uint256 escrowId) {
        require(
            msg.sender == escrows[escrowId].freelancer,
            "Only the freelancer can call this"
        );
        _;
    }

    function createJobEscrow(
        uint256 jobId,
        address freelancer,
        uint256 amount
    ) external returns (uint256) {
        require(freelancer != address(0), "Invalid freelancer address");
        require(freelancer != msg.sender, "Client cannot be freelancer");
        require(amount > 0, "Amount must be greater than zero");

        uint256 escrowId = escrowCount;

        escrows[escrowId] = Escrow({
            id: escrowId,
            jobId: jobId,
            client: msg.sender,
            freelancer: freelancer,
            amount: amount,
            status: EscrowStatus.Created,
            exists: true
        });

        escrowCount++;

        emit EscrowCreated(
            escrowId,
            jobId,
            msg.sender,
            freelancer,
            amount
        );

        return escrowId;
    }

    function fundEscrow(
        uint256 escrowId
    )
        external
        payable
        escrowExists(escrowId)
        onlyClient(escrowId)
    {
        Escrow storage escrow = escrows[escrowId];

        require(
            escrow.status == EscrowStatus.Created,
            "Escrow must be in Created status"
        );

        require(
            msg.value == escrow.amount,
            "Incorrect ETH amount"
        );

        escrow.status = EscrowStatus.Funded;

        emit EscrowFunded(escrowId, msg.value);
    }

    function markWorkSubmitted(
        uint256 escrowId
    )
        external
        escrowExists(escrowId)
        onlyFreelancer(escrowId)
    {
        Escrow storage escrow = escrows[escrowId];

        require(
            escrow.status == EscrowStatus.Funded,
            "Escrow must be Funded first"
        );

        escrow.status = EscrowStatus.Submitted;

        emit WorkSubmitted(escrowId);
    }

    function releasePayment(
        uint256 escrowId
    )
        external
        escrowExists(escrowId)
        onlyClient(escrowId)
    {
        Escrow storage escrow = escrows[escrowId];

        require(
            escrow.status == EscrowStatus.Submitted,
            "Work must be Submitted first"
        );

        escrow.status = EscrowStatus.Released;

        (bool success, ) = payable(escrow.freelancer).call{
            value: escrow.amount
        }("");

        require(success, "Payment transfer failed");

        emit PaymentReleased(
            escrowId,
            escrow.freelancer,
            escrow.amount
        );
    }

    function refundClient(
        uint256 escrowId
    )
        external
        escrowExists(escrowId)
        onlyClient(escrowId)
    {
        Escrow storage escrow = escrows[escrowId];

        require(
            escrow.status == EscrowStatus.Funded,
            "Only funded escrow can be refunded"
        );

        escrow.status = EscrowStatus.Refunded;

        (bool success, ) = payable(escrow.client).call{
            value: escrow.amount
        }("");

        require(success, "Refund transfer failed");

        emit ClientRefunded(
            escrowId,
            escrow.client,
            escrow.amount
        );
    }

    function getEscrow(
        uint256 escrowId
    )
        external
        view
        escrowExists(escrowId)
        returns (Escrow memory)
    {
        return escrows[escrowId];
    }
}