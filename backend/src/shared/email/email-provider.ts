// Represents an email message independently of its delivery mechanism
export interface EmailMessage {
    readonly to: string;
    readonly subject: string;
    readonly text: string;
}

// Defines the operations required by an email provider
export interface EmailProvider {

    // Sends an email without exposing internal delivery information
    send(message: EmailMessage): Promise<void>;
}