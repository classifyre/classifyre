
# NotificationPreferencesDto


## Properties

Name | Type
------------ | -------------
`emailEnabled` | boolean
`email` | string
`kinds` | [Array&lt;NotificationKindPreferenceDto&gt;](NotificationKindPreferenceDto.md)
`follows` | [Array&lt;NotificationFollowDto&gt;](NotificationFollowDto.md)

## Example

```typescript
import type { NotificationPreferencesDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "emailEnabled": null,
  "email": null,
  "kinds": null,
  "follows": null,
} satisfies NotificationPreferencesDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as NotificationPreferencesDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


