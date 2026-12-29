
# InstanceSettingsResponseDto


## Properties

Name | Type
------------ | -------------
`id` | number
`mcpEnabled` | boolean
`certifiedNeedsGovernedInputs` | boolean
`incidentRules` | [IncidentRulesDto](IncidentRulesDto.md)
`language` | string
`timezone` | string
`timeFormat` | string
`aiProviderConfigId` | string
`agentAiProviderConfigId` | string
`hfTokenSet` | boolean
`hfTokenInstanceSet` | boolean
`createdAt` | Date
`updatedAt` | Date

## Example

```typescript
import type { InstanceSettingsResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": 1,
  "mcpEnabled": true,
  "certifiedNeedsGovernedInputs": false,
  "incidentRules": null,
  "language": ENGLISH,
  "timezone": AUTOMATIC,
  "timeFormat": TWELVE_HOUR,
  "aiProviderConfigId": null,
  "agentAiProviderConfigId": null,
  "hfTokenSet": false,
  "hfTokenInstanceSet": false,
  "createdAt": null,
  "updatedAt": null,
} satisfies InstanceSettingsResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as InstanceSettingsResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


