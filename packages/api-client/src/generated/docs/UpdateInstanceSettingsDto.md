
# UpdateInstanceSettingsDto


## Properties

Name | Type
------------ | -------------
`mcpEnabled` | boolean
`certifiedNeedsGovernedInputs` | boolean
`incidentRules` | [UpdateIncidentRulesDto](UpdateIncidentRulesDto.md)
`language` | string
`timezone` | string
`timeFormat` | string
`aiProviderConfigId` | string
`agentAiProviderConfigId` | string
`hfToken` | string

## Example

```typescript
import type { UpdateInstanceSettingsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "mcpEnabled": true,
  "certifiedNeedsGovernedInputs": false,
  "incidentRules": null,
  "language": ENGLISH,
  "timezone": America/New_York,
  "timeFormat": TWELVE_HOUR,
  "aiProviderConfigId": null,
  "agentAiProviderConfigId": null,
  "hfToken": null,
} satisfies UpdateInstanceSettingsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UpdateInstanceSettingsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


