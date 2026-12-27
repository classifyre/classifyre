
# NotificationListResponseDto


## Properties

Name | Type
------------ | -------------
`notifications` | [Array&lt;NotificationResponseDto&gt;](NotificationResponseDto.md)
`total` | number
`unreadCount` | number
`needsActionCount` | number
`skip` | number
`take` | number

## Example

```typescript
import type { NotificationListResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "notifications": null,
  "total": null,
  "unreadCount": null,
  "needsActionCount": null,
  "skip": null,
  "take": null,
} satisfies NotificationListResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as NotificationListResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


