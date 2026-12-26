
# UpdateSourceDto


## Properties

Name | Type
------------ | -------------
`type` | string
`name` | string
`description` | string
`config` | object
`scheduleEnabled` | boolean
`scheduleCron` | string
`scheduleTimezone` | string
`storagePlaceId` | string

## Example

```typescript
import type { UpdateSourceDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "type": CONFLUENCE,
  "name": Company wiki,
  "description": Company wiki, scanned nightly for leaked secrets,
  "config": {"type":"CONFLUENCE","required":{"base_url":"https://your-domain.atlassian.net","account_email":"bot@your-company.com"},"masked":{"api_token":"your-api-token"},"optional":{"content":{"include_attachments":true}}},
  "scheduleEnabled": true,
  "scheduleCron": 30 1 * * *,
  "scheduleTimezone": UTC,
  "storagePlaceId": null,
} satisfies UpdateSourceDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UpdateSourceDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


