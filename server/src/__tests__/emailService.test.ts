import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import nodemailer from 'nodemailer';
import { sendEmail } from '../services/emailService';

describe('emailService', () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
        vi.restoreAllMocks();
        delete process.env.GMAIL_WEBHOOK_URL;
        delete process.env.GMAIL_WEBHOOK_SECRET;
        delete process.env.GMAIL_USER;
        delete process.env.GMAIL_APP_PASSWORD;
        delete process.env.RESEND_API_KEY;
    });

    afterEach(() => {
        process.env = { ...originalEnv };
    });

    it('sends Gmail over HTTPS when GMAIL_WEBHOOK_URL is configured (with base64 attachments)', async () => {
        process.env.GMAIL_WEBHOOK_URL = 'https://script.google.com/macros/s/test-deploy/exec';
        process.env.GMAIL_WEBHOOK_SECRET = 'top-secret';

        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
            new Response(JSON.stringify({ status: 'success', id: 'gas-123' }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            })
        );

        const result = await sendEmail({
            to: ['a@example.com', 'b@example.com'],
            subject: 'Test Report',
            html: '<p>Hello</p>',
            attachments: [
                {
                    filename: 'report.xlsx',
                    content: Buffer.from('excel-bytes'),
                    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                },
            ],
        });

        expect(result).toEqual({ id: 'gas-123' });
        expect(fetchMock).toHaveBeenCalledTimes(1);

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://script.google.com/macros/s/test-deploy/exec');
        expect(init?.method).toBe('POST');
        expect(init?.redirect).toBe('follow');

        const parsedBody = JSON.parse(String(init?.body));
        expect(parsedBody).toMatchObject({
            secret: 'top-secret',
            to: 'a@example.com, b@example.com',
            subject: 'Test Report',
            html: '<p>Hello</p>',
            senderName: 'NSS JSPM RSCOE',
            attachments: [
                {
                    filename: 'report.xlsx',
                    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    contentBase64: Buffer.from('excel-bytes').toString('base64'),
                },
            ],
        });
    });

    it('surfaces clear diagnostic error if Google Apps Script returns HTML login page', async () => {
        process.env.GMAIL_WEBHOOK_URL = 'https://script.google.com/macros/s/test-deploy/exec';

        vi.spyOn(globalThis, 'fetch').mockResolvedValue(
            new Response('<!DOCTYPE html><html>Sign in</html>', { status: 200 })
        );

        await expect(
            sendEmail({ to: 'a@example.com', subject: 'Hi', html: '<p>Hi</p>' })
        ).rejects.toThrow('Apps Script Web App access is set to "Anyone"');
    });

    it('falls back to Gmail SMTP when GMAIL_USER and GMAIL_APP_PASSWORD are set', async () => {
        process.env.GMAIL_USER = 'nss@example.com';
        process.env.GMAIL_APP_PASSWORD = 'app-password';

        const sendMail = vi.fn().mockResolvedValue({ messageId: 'smtp-456' });
        const createTransportSpy = vi
            .spyOn(nodemailer, 'createTransport')
            .mockReturnValue({ sendMail } as unknown as nodemailer.Transporter);

        const result = await sendEmail({
            to: 'vol@example.com',
            subject: 'Welcome',
            html: '<p>Welcome</p>',
        });

        expect(result).toEqual({ id: 'smtp-456' });
        expect(createTransportSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                host: 'smtp.gmail.com',
                port: 465,
                secure: true,
                connectionTimeout: 10_000,
            })
        );
        expect(sendMail).toHaveBeenCalledWith(
            expect.objectContaining({
                from: '"NSS JSPM RSCOE" <nss@example.com>',
                to: 'vol@example.com',
            })
        );
    });
});
